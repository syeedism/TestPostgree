import { useEffect, useMemo, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gRaf, gNow } from '../../../../lib/gameSpeed';

export interface SlideRound {
  key: number;
  result: number;
  target: number;
  won: boolean;
}

const CARD_W = 78;
const GAP = 6;
const STEP = CARD_W + GAP;
const STOP_INDEX = 46;
const TOTAL = 56;
const DURATION = 3400;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function slideDurationMs(): number {
  return reduced() ? 0 : DURATION + 500;
}

const fmt = (v: number) => (v >= 1000 ? `${Math.round(v).toLocaleString('en-US')}x` : `${v.toFixed(2)}x`);

/** Deterministic filler value: mostly low multipliers, occasional big ones, like a real crash tape. */
function filler(seed: number, i: number): number {
  let x = (seed * 9301 + i * 49297 + 233280) % 233280;
  x = (x * 16807) % 2147483647;
  const u = (x % 10000) / 10000;
  return Math.max(1, Math.round((0.99 / Math.max(0.0125, 1 - u * 0.9875)) * 100) / 100);
}

const CSS = `
.sl-wrap{position:relative;height:150px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 120% at 50% 0%,#2b1d0d,#0f0b07 70%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.75)}
.sl-wrap::before,.sl-wrap::after{content:"";position:absolute;top:0;bottom:0;width:22%;z-index:3;pointer-events:none}
.sl-wrap::before{left:0;background:linear-gradient(90deg,#0f0b07,transparent)}
.sl-wrap::after{right:0;background:linear-gradient(270deg,#0f0b07,transparent)}
.sl-track{position:absolute;top:26px;left:0;display:flex;gap:${GAP}px;will-change:transform}
.sl-card{flex:0 0 ${CARD_W}px;height:98px;border-radius:12px;display:flex;align-items:center;justify-content:center;font:900 17px ui-monospace,monospace;border:1px solid rgba(255,255,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 4px 10px rgba(0,0,0,.5)}
.sl-low{background:linear-gradient(180deg,#3a2a24,#1d1512);color:#a08a7c}
.sl-win{background:linear-gradient(180deg,#14543a,#0b2a1d);color:#7dffc0;border-color:rgba(75,227,154,.5)}
.sl-card.sl-stop{animation:sl-stop .6s cubic-bezier(.2,.9,.3,1.3) both;z-index:2;position:relative}
.sl-card.sl-stop.sl-win{box-shadow:0 0 30px rgba(52,211,153,.9);border-color:#c6ffe3}
.sl-card.sl-stop.sl-low{box-shadow:0 0 30px rgba(255,90,70,.8);border-color:#ff9b8c;color:#ffb0a2}
.sl-pointer{position:absolute;left:50%;top:0;bottom:0;width:3px;margin-left:-1.5px;background:linear-gradient(180deg,#F8D98B,#E5A93C);box-shadow:0 0 14px rgba(248,217,139,.9);z-index:4}
.sl-pointer::before{content:"";position:absolute;left:-7px;top:-1px;border:8px solid transparent;border-top:10px solid #F8D98B;border-bottom:0}
.sl-tag{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);z-index:5;font:800 10px ui-monospace,monospace;letter-spacing:.14em;color:#c9b88f;text-transform:uppercase;white-space:nowrap}
@keyframes sl-stop{0%{transform:scale(1)}40%{transform:scale(1.18)}100%{transform:scale(1.08)}}
@media (prefers-reduced-motion:reduce){.sl-card.sl-stop{animation:none!important}}
`;

/** Slide: a multiplier tape scrolls under the pointer and eases to rest on the result. Visual only. */
export function SlideTape({ round, target }: { round: SlideRound | null; target: number }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const rafRef = useRef<number | null>(null);

  const t = round?.target ?? target;
  const cards = useMemo(() => {
    const seed = round?.key ?? 1;
    return Array.from({ length: TOTAL }, (_, i) => (round && i === STOP_INDEX ? round.result : filler(seed, i)));
  }, [round?.key, round?.result]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const track = trackRef.current;
    const wrap = wrapRef.current;
    if (!track || !wrap) return;
    const half = () => wrap.clientWidth / 2;
    const xFor = (idx: number, off = 0) => half() - (idx * STEP + CARD_W / 2) + off;
    if (!round) {
      setDone(false);
      track.style.transform = `translateX(${xFor(8)}px)`;
      return;
    }
    // Land slightly off-centre inside the card for realism.
    const jitter = ((round.key * 37) % 40) - 20;
    const startX = xFor(2);
    const endX = xFor(STOP_INDEX, -jitter);
    if (reduced()) {
      track.style.transform = `translateX(${endX}px)`;
      setDone(true);
      return;
    }
    setDone(false);
    soundFX.launch();
    const t0 = gNow();
    let lastIdx = -1;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / DURATION);
      const e = 1 - Math.pow(1 - p, 4);
      const x = startX + (endX - startX) * e;
      track.style.transform = `translateX(${x}px)`;
      const idx = Math.floor((half() - x) / STEP);
      if (idx !== lastIdx && p < 1) {
        lastIdx = idx;
        soundFX.pegTick(idx);
      }
      if (p < 1) rafRef.current = gRaf(step);
      else {
        setDone(true);
        if (round.won) soundFX.cashOut();
        else soundFX.bust();
      }
    };
    rafRef.current = gRaf(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={wrapRef} className="sl-wrap" role="img" aria-label="Slide multiplier tape">
      <style>{CSS}</style>
      <div className="sl-pointer" />
      <div ref={trackRef} className="sl-track">
        {cards.map((v, i) => {
          const win = v >= t;
          const stop = Boolean(round) && done && i === STOP_INDEX;
          return (
            <div key={i} className={`sl-card ${win ? 'sl-win' : 'sl-low'} ${stop ? 'sl-stop' : ''}`}>
              {fmt(v)}
            </div>
          );
        })}
      </div>
      <div className="sl-tag">
        {!round ? `Green cards win · target ${fmt(t)}` : !done ? 'Sliding…' : round.won ? `Landed ${fmt(round.result)} — you win` : `Landed ${fmt(round.result)} — below ${fmt(round.target)}`}
      </div>
    </div>
  );
}
