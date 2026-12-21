import React, { useEffect, useImperativeHandle, useRef } from 'react';

export interface ParticleCanvasHandle {
  burst: (color: string, secondaryColor: string, count?: number) => void;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
}

const POOL_SIZE = 120;

export const ParticleCanvas = React.forwardRef<ParticleCanvasHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const poolRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  useEffect(() => {
    poolRef.current = Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      color: '#f2b824',
      life: 0,
      maxLife: 1,
      rot: 0,
      vrot: 0,
    }));

    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const tick = (now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      rafRef.current = null;
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      rafRef.current = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const rawDt = lastTimeRef.current ? (now - lastTimeRef.current) / 1000 : 0.016;
    const dt = Math.min(rawDt, 0.05);
    lastTimeRef.current = now;

    ctx.clearRect(0, 0, rect.width, rect.height);
    let anyActive = false;

    for (const p of poolRef.current) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      anyActive = true;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }

    if (anyActive) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      rafRef.current = null;
      lastTimeRef.current = 0;
    }
  };

  useImperativeHandle(ref, () => ({
    burst(color: string, secondaryColor: string, count = 28) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height * 0.45;
      let spawned = 0;
      for (const p of poolRef.current) {
        if (p.active) continue;
        const angle = Math.random() * Math.PI * 2;
        const speed = 130 + Math.random() * 290;
        p.active = true;
        p.x = cx + (Math.random() - 0.5) * 140;
        p.y = cy + (Math.random() - 0.5) * 80;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - 170;
        p.size = 5 + Math.random() * 7;
        p.color = Math.random() > 0.35 ? color : secondaryColor;
        p.life = 0;
        p.maxLife = 0.65 + Math.random() * 0.55;
        p.rot = Math.random() * Math.PI;
        p.vrot = (Math.random() - 0.5) * 10;
        spawned++;
        if (spawned >= count) break;
      }
      if (rafRef.current === null) {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(tick);
      }
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
      aria-hidden="true"
    />
  );
});

ParticleCanvas.displayName = 'ParticleCanvas';
