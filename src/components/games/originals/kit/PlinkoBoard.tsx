import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import type { RiskLevel } from '../../../../utils/payoutMath';

export interface PlinkoDropEvent {
  path: number[];
  bucket: number;
  multiplier: number;
  betAmount: number;
  payout: number;
  onLand: () => void;
}

export interface PlinkoBoardHandle {
  launchBall: (event: PlinkoDropEvent) => void;
  clearBalls: () => void;
}

interface PlinkoBoardProps {
  rows: 8 | 12 | 16;
  risk: RiskLevel;
  multipliers: number[];
  betAmount: number;
  history: Array<{ multiplier: number; bucket: number; profit: number }>;
  onActiveCountChange?: (count: number) => void;
}

interface ActiveBall {
  id: number;
  path: number[];
  bucket: number;
  multiplier: number;
  betAmount: number;
  payout: number;
  onLand: () => void;
  startedAt: number;
  stepMs: number;
  dropInMs: number;
  lastStepTriggered: number;
  trail: Array<{ x: number; y: number }>;
  hueColor: string;
  done: boolean;
}

interface PegFlash {
  r: number;
  c: number;
  startedAt: number;
  color: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  color: string;
  size: number;
}

interface FloatingTag {
  x: number;
  y: number;
  text: string;
  born: number;
  life: number;
  color: string;
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let res = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) {
    res = (res * (n - i + 1)) / i;
  }
  return res;
}

function formatBucketLabel(mult: number, rows: number): string {
  if (mult >= 1000) return `${(mult / 1000).toFixed(mult % 1000 === 0 ? 0 : 1)}k`;
  if (mult >= 100) return Math.round(mult).toString();
  if (rows === 16 && mult >= 10) return Number.isInteger(mult) ? `${mult}` : mult.toFixed(1);
  if (Number.isInteger(mult)) return `${mult}x`;
  return mult < 10 ? `${mult.toFixed(mult * 10 === Math.round(mult * 10) ? 1 : 2)}` : `${mult.toFixed(1)}`;
}

function bucketTone(idx: number, total: number, mult: number): {
  bg: string;
  border: string;
  text: string;
  glow: string;
} {
  const dist = Math.abs(idx - (total - 1) / 2) / Math.max(1, (total - 1) / 2);
  if (dist > 0.8 || mult >= 20) {
    return {
      bg: 'linear-gradient(180deg, #E53935 0%, #B71C1C 100%)',
      border: 'rgba(255, 138, 128, 0.45)',
      text: '#FFFFFF',
      glow: '#E53935',
    };
  }
  if (dist > 0.52 || mult >= 4) {
    return {
      bg: 'linear-gradient(180deg, #F26419 0%, #C84300 100%)',
      border: 'rgba(255, 183, 77, 0.45)',
      text: '#FFFFFF',
      glow: '#F26419',
    };
  }
  if (dist > 0.26 || mult >= 1.2) {
    return {
      bg: 'linear-gradient(180deg, #F4B41A 0%, #D9820B 100%)',
      border: 'rgba(255, 224, 130, 0.55)',
      text: '#0E0D0B',
      glow: '#F4B41A',
    };
  }
  return {
    bg: 'linear-gradient(180deg, #2D2821 0%, #1C1914 100%)',
    border: 'rgba(244, 180, 26, 0.18)',
    text: '#F5F1E8',
    glow: '#F4B41A',
  };
}

export const PlinkoBoard = React.forwardRef<PlinkoBoardHandle, PlinkoBoardProps>(
  function PlinkoBoard({ rows, risk, multipliers, betAmount, history, onActiveCountChange }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const ballsRef = useRef<ActiveBall[]>([]);
    const flashesRef = useRef<PegFlash[]>([]);
    const sparksRef = useRef<Spark[]>([]);
    const tagsRef = useRef<FloatingTag[]>([]);
    const bucketHitRef = useRef<Record<number, number>>({});
    const gatePulseRef = useRef<number>(0);
    const shakeRef = useRef<{ at: number; power: number }>({ at: -9999, power: 0 });
    const ringsRef = useRef<Array<{ x: number; y: number; born: number; color: string }>>([]);
    const nextBallIdRef = useRef(1);
    const rafRef = useRef<number | null>(null);
    const rowsRef = useRef(rows);
    const onActiveCountChangeRef = useRef(onActiveCountChange);

    const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
    const [activePocketPulse, setActivePocketPulse] = useState<Record<number, number>>({});
    const [liveCount, setLiveCount] = useState(0);

    useEffect(() => {
      rowsRef.current = rows;
      // Clear visual transients if row count changes
      ballsRef.current = [];
      flashesRef.current = [];
      sparksRef.current = [];
      tagsRef.current = [];
      bucketHitRef.current = {};
      setActivePocketPulse({});
      setLiveCount(0);
      onActiveCountChangeRef.current?.(0);
    }, [rows]);

    useEffect(() => {
      onActiveCountChangeRef.current = onActiveCountChange;
    }, [onActiveCountChange]);

    // Compute exact normalized board geometry in 0..1 space for alignment with HTML pockets
    const geo = useMemo(() => {
      const topPad = 0.1; // Room for drop funnel
      const bottomPad = 0.085; // Gap above buckets
      const sidePad = 0.04;
      const numBottomPegs = rows + 2;
      const dx = (1 - sidePad * 2) / (numBottomPegs - 1);
      const dy = (1 - topPad - bottomPad) / Math.max(1, rows - 1);
      return { topPad, bottomPad, sidePad, dx, dy, numBottomPegs };
    }, [rows]);

    const bucketProbabilities = useMemo(() => {
      const total = 2 ** rows;
      return multipliers.map((_, idx) => (binomial(rows, idx) / total) * 100);
    }, [rows, multipliers]);

    useImperativeHandle(
      ref,
      () => ({
        launchBall(event: PlinkoDropEvent) {
          const now = performance.now();
          const stepMs = rowsRef.current === 16 ? 78 : rowsRef.current === 12 ? 96 : 118;
          const color =
            event.multiplier >= 10
              ? '#E53935'
              : event.multiplier >= 2
              ? '#F26419'
              : '#F4B41A';

          ballsRef.current.push({
            id: nextBallIdRef.current++,
            path: event.path,
            bucket: event.bucket,
            multiplier: event.multiplier,
            betAmount: event.betAmount,
            payout: event.payout,
            onLand: event.onLand,
            startedAt: now,
            stepMs,
            dropInMs: 110,
            lastStepTriggered: -1,
            trail: [],
            hueColor: color,
            done: false,
          });
          gatePulseRef.current = now;
          const count = ballsRef.current.filter((b) => !b.done).length;
          setLiveCount(count);
          onActiveCountChangeRef.current?.(count);
        },
        clearBalls() {
          ballsRef.current = [];
          flashesRef.current = [];
          sparksRef.current = [];
          tagsRef.current = [];
          setLiveCount(0);
          onActiveCountChangeRef.current?.(0);
        },
      }),
      []
    );

    // 60fps canvas animation loop (runs cleanly for idle sheen, peg flashes, multi-ball physics)
    useEffect(() => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const resize = () => {
        const rect = wrap.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(280, Math.round(rect.width));
        const h = Math.max(220, Math.round(rect.height));
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(wrap);

      const getPegXY = (r: number, c: number, w: number, h: number) => {
        const count = r + 3;
        const centerX = w / 2;
        const dxPx = geo.dx * w;
        const dyPx = geo.dy * h;
        const x = centerX + (c - (count - 1) / 2) * dxPx;
        const y = geo.topPad * h + r * dyPx;
        return { x, y };
      };

      const render = (now: number) => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.width / dpr;
        const h = canvas.height / dpr;
        const rCount = rowsRef.current;
        const dxPx = geo.dx * w;
        const dyPx = geo.dy * h;
        const pegRadius = Math.max(2.2, Math.min(4.6, dxPx * (rCount === 16 ? 0.13 : rCount === 12 ? 0.125 : 0.115)));
        const ballRadius = Math.max(4.4, Math.min(9.5, dxPx * 0.255));

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        // Subtle pyramid guide rail aura
        const topCenter = getPegXY(0, 1, w, h);
        const botLeft = getPegXY(rCount - 1, 0, w, h);
        const botRight = getPegXY(rCount - 1, rCount + 1, w, h);
        const funnelGrad = ctx.createLinearGradient(0, 0, 0, h);
        funnelGrad.addColorStop(0, 'rgba(244, 180, 26, 0.08)');
        funnelGrad.addColorStop(0.55, 'rgba(242, 100, 25, 0.03)');
        funnelGrad.addColorStop(1, 'rgba(211, 47, 47, 0.04)');

        ctx.beginPath();
        ctx.moveTo(topCenter.x - dxPx * 1.4, topCenter.y - dyPx * 0.6);
        ctx.lineTo(topCenter.x + dxPx * 1.4, topCenter.y - dyPx * 0.6);
        ctx.lineTo(botRight.x + dxPx * 0.55, h);
        ctx.lineTo(botLeft.x - dxPx * 0.55, h);
        ctx.closePath();
        ctx.fillStyle = funnelGrad;
        ctx.fill();

        // Crisp subtle diagonal pyramid edge rails
        ctx.strokeStyle = 'rgba(244, 180, 26, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(topCenter.x - dxPx * 1.32, topCenter.y - dyPx * 0.5);
        ctx.lineTo(botLeft.x - dxPx * 0.45, h - 2);
        ctx.moveTo(topCenter.x + dxPx * 1.32, topCenter.y - dyPx * 0.5);
        ctx.lineTo(botRight.x + dxPx * 0.45, h - 2);
        ctx.stroke();

        // Top launcher chute
        const gateAge = (now - gatePulseRef.current) / 360;
        const gateGlow = gateAge >= 0 && gateAge < 1 ? 1 - gateAge : 0;
        const chuteW = Math.max(30, dxPx * 1.45);
        const chuteH = Math.max(12, geo.topPad * h * 0.54);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(w / 2 - chuteW / 2, 3, chuteW, chuteH, [0, 0, 10, 10]);
        ctx.fillStyle = '#0E1428';
        ctx.fill();
        ctx.strokeStyle = gateGlow > 0
          ? `rgba(244, 180, 26, ${0.4 + gateGlow * 0.55})`
          : 'rgba(244, 180, 26, 0.25)';
        ctx.lineWidth = gateGlow > 0 ? 1.8 : 1;
        ctx.stroke();
        // Inner amber slot dot
        ctx.beginPath();
        ctx.arc(w / 2, chuteH - 3, Math.max(2.5, ballRadius * 0.42), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(244, 180, 26, ${0.45 + gateGlow * 0.5})`;
        ctx.fill();
        ctx.restore();

        // Peg flash map lookup
        const activeFlashes = flashesRef.current.filter((f) => now - f.startedAt < 460);
        flashesRef.current = activeFlashes;

        // Draw expanding ripple rings first (behind pegs)
        for (const f of activeFlashes) {
          const t = (now - f.startedAt) / 460;
          const pos = getPegXY(f.r, f.c, w, h);
          const ringR = pegRadius + t * Math.max(12, dxPx * 0.55);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = f.color;
          ctx.globalAlpha = (1 - t) * 0.6;
          ctx.lineWidth = 2 * (1 - t * 0.5);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Draw pegs (3D metallic chrome/amber nodes)
        for (let r = 0; r < rCount; r++) {
          const count = r + 3;
          for (let c = 0; c < count; c++) {
            const { x, y } = getPegXY(r, c, w, h);
            const hit = activeFlashes.find((f) => f.r === r && f.c === c);
            const hitStrength = hit ? Math.max(0, 1 - (now - hit.startedAt) / 460) : 0;

            if (hitStrength > 0.05) {
              ctx.beginPath();
              ctx.arc(x, y, pegRadius * (1.8 + hitStrength * 1.1), 0, Math.PI * 2);
              ctx.fillStyle = hit!.color;
              ctx.globalAlpha = hitStrength * 0.28;
              ctx.fill();
              ctx.globalAlpha = 1;
            }

            // Base metallic circle
            const pGrad = ctx.createRadialGradient(
              x - pegRadius * 0.35,
              y - pegRadius * 0.35,
              pegRadius * 0.1,
              x,
              y,
              pegRadius
            );
            if (hitStrength > 0.1) {
              pGrad.addColorStop(0, '#FFFFFF');
              pGrad.addColorStop(0.55, hit!.color);
              pGrad.addColorStop(1, '#7A3800');
            } else {
              pGrad.addColorStop(0, '#F5F1E8');
              pGrad.addColorStop(0.45, '#B8AFA0');
              pGrad.addColorStop(1, '#4C453B');
            }

            ctx.beginPath();
            ctx.arc(x, y, pegRadius * (1 + hitStrength * 0.22), 0, Math.PI * 2);
            ctx.fillStyle = pGrad;
            ctx.fill();
          }
        }

        // Step & draw active balls with parabolic hops
        let activeChanged = false;
        let newlyLandedPulse: Record<number, number> | null = null;

        for (const ball of ballsRef.current) {
          if (ball.done) continue;
          const elapsed = now - ball.startedAt;
          let bx = w / 2;
          let by = chuteH * 0.7;

          if (elapsed < ball.dropInMs) {
            const p = elapsed / ball.dropInMs;
            const eased = p * p;
            const p0 = getPegXY(0, 1, w, h);
            bx = w / 2;
            by = chuteH * 0.6 + eased * (p0.y - pegRadius - ballRadius - chuteH * 0.6);
          } else {
            const simElapsed = elapsed - ball.dropInMs;
            const stepFloat = simElapsed / ball.stepMs;
            const stepIdx = Math.floor(stepFloat);

            if (stepIdx < rCount) {
              const t = stepFloat - stepIdx;

              // Trigger peg hit flash at start of each step
              if (stepIdx > ball.lastStepTriggered) {
                ball.lastStepTriggered = stepIdx;
                // Compute which peg in row stepIdx was struck
                let rightBefore = 0;
                for (let k = 0; k < stepIdx; k++) rightBefore += ball.path[k];
                const pegCol = 1 + rightBefore;
                soundFX.pegTick(stepIdx);
                flashesRef.current.push({
                  r: stepIdx,
                  c: pegCol,
                  startedAt: now,
                  color: ball.hueColor,
                });
              }

              // Compute start & end column offsets
              let prevOffset = 0;
              for (let k = 0; k < stepIdx; k++) prevOffset += ball.path[k] === 1 ? 0.5 : -0.5;
              const dir = ball.path[stepIdx] === 1 ? 0.5 : -0.5;
              const nextOffset = prevOffset + dir;

              const startX = w / 2 + prevOffset * dxPx;
              const endX = w / 2 + nextOffset * dxPx;
              const startY = geo.topPad * h + stepIdx * dyPx - pegRadius - ballRadius * 0.45;
              const endY =
                stepIdx === rCount - 1
                  ? h - 2
                  : geo.topPad * h + (stepIdx + 1) * dyPx - pegRadius - ballRadius * 0.45;

              // Smooth outward ease for X + gravity bounce arc for Y
              const xEase = 1 - (1 - t) * (1 - t);
              const bounceArc = Math.sin(t * Math.PI) * Math.min(12, dyPx * 0.36);
              const yEase = t * t * (0.45 + 0.55 * t) + 0.55 * t * (1 - t);
              bx = startX + (endX - startX) * xEase;
              by = startY + (endY - startY) * yEase - bounceArc;
            } else {
              // Ball landed in exact bucket!
              ball.done = true;
              activeChanged = true;
              const bucketX = w / 2 + (ball.bucket - rCount / 2) * dxPx;
              bucketHitRef.current[ball.bucket] = now;
              newlyLandedPulse = {
                ...(newlyLandedPulse || {}),
                [ball.bucket]: now,
              };

              // Spawn landing sparks
              const sparkColor =
                ball.multiplier >= 10 ? '#E53935' : ball.multiplier >= 1 ? '#F4B41A' : '#B8AFA0';
              const sparkCount = ball.multiplier >= 5 ? 16 : 9;
              for (let s = 0; s < sparkCount; s++) {
                const angle = -Math.PI * (0.12 + Math.random() * 0.76);
                const speed = 35 + Math.random() * (ball.multiplier >= 5 ? 110 : 65);
                sparksRef.current.push({
                  x: bucketX,
                  y: h - 3,
                  vx: Math.cos(angle) * speed,
                  vy: Math.sin(angle) * speed,
                  born: now,
                  life: 360 + Math.random() * 240,
                  color: sparkColor,
                  size: ball.multiplier >= 5 ? 2.6 : 1.9,
                });
              }

              // Floating multiplier tag
              if (ball.multiplier >= 1) {
                tagsRef.current.push({
                  x: bucketX,
                  y: h - 18,
                  text: `${ball.multiplier}x`,
                  born: now,
                  life: 780,
                  color: ball.multiplier >= 10 ? '#FF8A80' : '#FFD04D',
                });
              }

              soundFX.plinkoLand(ball.multiplier);
              if (ball.multiplier >= 5) shakeRef.current = { at: now, power: ball.multiplier >= 20 ? 7 : 4 };
              if (ball.multiplier >= 1) ringsRef.current.push({ x: bucketX, y: h - 4, born: now, color: sparkColor });
              ball.onLand();
              continue;
            }
          }

          // Update tapered comet trail
          ball.trail.push({ x: bx, y: by });
          if (ball.trail.length > 14) ball.trail.shift();

          for (let ti = 0; ti < ball.trail.length - 1; ti++) {
            const pt = ball.trail[ti];
            const frac = (ti + 1) / ball.trail.length;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, ballRadius * (0.3 + frac * 0.52), 0, Math.PI * 2);
            ctx.fillStyle = ball.hueColor;
            ctx.globalAlpha = frac * 0.34;
            ctx.fill();
          }
          ctx.globalAlpha = 1;

          // Outer glow halo
          const halo = ctx.createRadialGradient(bx, by, ballRadius * 0.2, bx, by, ballRadius * 2.1);
          halo.addColorStop(0, 'rgba(244, 180, 26, 0.55)');
          halo.addColorStop(1, 'rgba(244, 180, 26, 0)');
          ctx.beginPath();
          ctx.arc(bx, by, ballRadius * 2.1, 0, Math.PI * 2);
          ctx.fillStyle = halo;
          ctx.fill();

          // Glossy 3D sphere body
          const sGrad = ctx.createRadialGradient(
            bx - ballRadius * 0.35,
            by - ballRadius * 0.38,
            ballRadius * 0.12,
            bx,
            by,
            ballRadius
          );
          sGrad.addColorStop(0, '#FFFDF5');
          sGrad.addColorStop(0.35, '#FFD04D');
          sGrad.addColorStop(0.75, '#F26419');
          sGrad.addColorStop(1, '#8F2D00');
          ctx.beginPath();
          ctx.arc(bx, by, ballRadius, 0, Math.PI * 2);
          ctx.fillStyle = sGrad;
          ctx.fill();
          // specular highlight + rim for a glossy metal look
          ctx.beginPath();
          ctx.ellipse(bx - ballRadius * 0.32, by - ballRadius * 0.4, ballRadius * 0.28, ballRadius * 0.16, -0.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(255,230,160,0.55)';
          ctx.beginPath();
          ctx.arc(bx, by, ballRadius - 0.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Landing shockwave rings
        ringsRef.current = ringsRef.current.filter((rg) => now - rg.born < 520);
        for (const rg of ringsRef.current) {
          const q = (now - rg.born) / 520;
          ctx.beginPath();
          ctx.arc(rg.x, rg.y, 6 + q * dxPx * 1.8, 0, Math.PI * 2);
          ctx.strokeStyle = rg.color;
          ctx.globalAlpha = (1 - q) * 0.8;
          ctx.lineWidth = 2.5 * (1 - q) + 0.5;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Board shake on big pockets (applied to the wrapper so the whole stage jolts)
        const sk = shakeRef.current;
        const skAge = (now - sk.at) / 420;
        if (skAge >= 0 && skAge < 1 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          const amp = sk.power * (1 - skAge);
          wrap.style.transform = `translate(${(Math.sin(now * 0.09) * amp).toFixed(1)}px, ${(Math.cos(now * 0.11) * amp * 0.6).toFixed(1)}px)`;
        } else if (wrap.style.transform) {
          wrap.style.transform = '';
        }

        // Clean finished balls
        if (activeChanged) {
          ballsRef.current = ballsRef.current.filter((b) => !b.done);
          const count = ballsRef.current.length;
          setLiveCount(count);
          onActiveCountChangeRef.current?.(count);
        }
        if (newlyLandedPulse) {
          const added = newlyLandedPulse;
          setActivePocketPulse((prev) => ({ ...prev, ...added }));
          window.setTimeout(() => {
            setActivePocketPulse((prev) => {
              const next = { ...prev };
              let changed = false;
              for (const [k, ts] of Object.entries(added)) {
                const idx = Number(k);
                if (next[idx] === ts) {
                  delete next[idx];
                  changed = true;
                }
              }
              return changed ? next : prev;
            });
          }, 430);
        }

        // Render sparks
        const nextSparks: Spark[] = [];
        for (const sp of sparksRef.current) {
          const age = now - sp.born;
          if (age >= sp.life) continue;
          const t = age / sp.life;
          const dt = 0.016;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy += 220 * dt;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size * (1 - t * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = sp.color;
          ctx.globalAlpha = 1 - t;
          ctx.fill();
          nextSparks.push(sp);
        }
        sparksRef.current = nextSparks;
        ctx.globalAlpha = 1;

        // Render floating multiplier tags
        const nextTags: FloatingTag[] = [];
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        for (const tag of tagsRef.current) {
          const age = now - tag.born;
          if (age >= tag.life) continue;
          const t = age / tag.life;
          const yOff = t * 28;
          ctx.globalAlpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          ctx.fillStyle = tag.color;
          ctx.fillText(tag.text, tag.x, tag.y - yOff);
          nextTags.push(tag);
        }
        tagsRef.current = nextTags;
        ctx.globalAlpha = 1;

        ctx.restore();
        rafRef.current = window.requestAnimationFrame(render);
      };

      rafRef.current = window.requestAnimationFrame(render);
      return () => {
        ro.disconnect();
        if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      };
    }, [geo]);

    const latestHit = history[0] ?? null;

    // Exact pocket bar width & centering matching bottom peg gaps!
    const pocketStripWidthPct = (rows + 1) * geo.dx * 100;
    const pocketStripLeftPct = (100 - pocketStripWidthPct) / 2;

    return (
      <div className="w-full max-w-3xl space-y-2 select-none">
        {/* Top Stage Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-3 text-xs font-mono">
            <span style={{ color: 'var(--hd-text-secondary)' }}>
              {rows} Rows · <span className="capitalize">{risk}</span> Risk
            </span>
            {liveCount > 0 && (
              <span style={{ color: 'var(--hd-amber)' }}>
                {liveCount} {liveCount === 1 ? 'sphere' : 'spheres'} active
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {latestHit ? (
              <div
                key={`${latestHit.multiplier}-${history.length}`}
                className="flex items-baseline gap-2 font-mono hd-pop-in"
              >
                <span
                  className="text-lg font-bold"
                  style={{
                    color: latestHit.multiplier >= 1 ? 'var(--hd-amber)' : 'var(--hd-crimson-bright)',
                  }}
                >
                  {latestHit.multiplier}x
                </span>
                <span
                  className="text-xs font-medium"
                  style={{
                    color: latestHit.profit >= 0 ? 'var(--hd-text)' : 'var(--hd-text-muted)',
                  }}
                >
                  {latestHit.profit >= 0 ? `+$${latestHit.profit.toFixed(2)}` : `-$${Math.abs(latestHit.profit).toFixed(2)}`}
                </span>
              </div>
            ) : (
              <span className="text-xs font-mono" style={{ color: 'var(--hd-text-muted)' }}>
                Drop spheres to reveal payout hits
              </span>
            )}
          </div>
        </div>

        {/* Recessed Board Frame */}
        <div
          className="rounded-2xl border p-2 sm:p-3 relative overflow-hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(16, 14, 12, 0.85) 0%, rgba(12, 10, 9, 0.92) 100%)',
            borderColor: 'rgba(244, 180, 26, 0.16)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.04), inset 0 -18px 36px rgba(0, 0, 0, 0.45)',
          }}
        >
          {/* High-DPI Interactive Pegboard Canvas */}
          <div ref={wrapRef} className="w-full h-[235px] sm:h-[275px] md:h-[295px] relative">
            <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />
          </div>

          {/* Pixel-Aligned Multiplier Pockets Directly Under Bottom Gaps */}
          <div className="relative w-full h-8 sm:h-9 mt-0.5">
            <div
              className="absolute top-0 bottom-0 grid gap-[2px] sm:gap-1"
              style={{
                left: `${pocketStripLeftPct}%`,
                width: `${pocketStripWidthPct}%`,
                gridTemplateColumns: `repeat(${multipliers.length}, minmax(0, 1fr))`,
              }}
            >
              {multipliers.map((mult, idx) => {
                const tone = bucketTone(idx, multipliers.length, mult);
                const hitAt = activePocketPulse[idx] ?? 0;
                const isRecentHit = hitAt > 0 && performance.now() - hitAt < 450;
                const isLatest = latestHit?.bucket === idx;
                const isHovered = hoveredBucket === idx;

                return (
                  <button
                    key={`${rows}-${idx}`}
                    type="button"
                    onMouseEnter={() => setHoveredBucket(idx)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    onFocus={() => setHoveredBucket(idx)}
                    onBlur={() => setHoveredBucket(null)}
                    aria-label={`Multiplier pocket ${mult}x (${bucketProbabilities[idx].toFixed(2)}% chance)`}
                    className="rounded-md sm:rounded-lg border flex items-center justify-center font-mono font-bold transition-transform duration-150 overflow-hidden"
                    style={{
                      background: tone.bg,
                      borderColor: isRecentHit || isHovered ? '#FFFFFF' : isLatest ? 'rgba(255,255,255,0.65)' : tone.border,
                      color: tone.text,
                      fontSize: rows === 16 ? 'clamp(7.5px, 0.95vw, 10px)' : rows === 12 ? 'clamp(8.5px, 1.05vw, 11px)' : 'clamp(10px, 1.2vw, 12px)',
                      transform: isRecentHit ? 'translateY(4px) scale(0.95)' : isHovered ? 'translateY(-1px)' : 'none',
                      boxShadow: isRecentHit
                        ? `0 0 14px ${tone.glow}`
                        : isLatest
                        ? `0 2px 8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.35)`
                        : '0 2px 0 rgba(0,0,0,0.5)',
                    }}
                  >
                    <span className="leading-none tracking-tighter">
                      {formatBucketLabel(mult, rows)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hover Probability Inspector Footer */}
          <div className="mt-2.5 min-h-[20px] flex items-center justify-center text-center text-[11px] font-mono leading-snug px-1">
            {hoveredBucket !== null ? (
              <span style={{ color: 'var(--hd-text-secondary)' }}>
                Pocket{' '}
                <strong style={{ color: 'var(--hd-amber)' }}>
                  {multipliers[hoveredBucket]}x
                </strong>{' '}
                · Payout{' '}
                <strong style={{ color: 'var(--hd-text)' }}>
                  ${(betAmount * multipliers[hoveredBucket]).toFixed(2)}
                </strong>{' '}
                · Chance{' '}
                <strong style={{ color: 'var(--hd-text)' }}>
                  {bucketProbabilities[hoveredBucket].toFixed(
                    bucketProbabilities[hoveredBucket] < 0.1 ? 4 : 2
                  )}
                  %
                </strong>
              </span>
            ) : (
              <span style={{ color: 'var(--hd-text-muted)' }}>
                <span className="hidden sm:inline">Hover any pocket to inspect exact binomial probability &amp; payout</span>
                <span className="sm:hidden">Tap any pocket for odds &amp; payout</span>
              </span>
            )}
          </div>
        </div>

        {/* Hit History Strip */}
        {history.length > 0 && (
          <div className="flex items-center justify-center flex-wrap gap-1.5 pt-0.5">
            {history.slice(0, 10).map((item, i) => {
              const tone = bucketTone(item.bucket, multipliers.length, item.multiplier);
              return (
                <div
                  key={`${i}-${item.multiplier}-${item.bucket}`}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold border ${
                    i === 0 ? 'hd-pop-in' : ''
                  }`}
                  style={{
                    background: tone.bg,
                    borderColor: i === 0 ? '#FFFFFF' : tone.border,
                    color: tone.text,
                    opacity: i === 0 ? 1 : Math.max(0.55, 1 - i * 0.05),
                  }}
                >
                  {item.multiplier}x
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
