import React from 'react';
import { SNAKES_BOARDS, SnakesRiskMode, tileToPercentCenter } from '../../../games/studio/snakesEngine';

export interface SnakeCurveSpec {
  headTile: number;
  tailTile: number;
  h: { x: number; y: number };
  c1: { x: number; y: number };
  c2: { x: number; y: number };
  t: { x: number; y: number };
  pathD: string;
  headAngleDeg: number;
}

/** Shared deterministic cubic Bezier curve builder so both SVG snake AND sliding token share the exact path! */
export function buildSnakeCurve(headTile: number, tailTile: number, idx: number): SnakeCurveSpec {
  const h = tileToPercentCenter(headTile);
  const t = tileToPercentCenter(tailTile);
  const dx = t.x - h.x;
  const dy = t.y - h.y;
  const dist = Math.hypot(dx, dy) || 1;
  // Normal perpendicular vector for natural sinuous S-coils
  const nx = -dy / dist;
  const ny = dx / dist;
  const side = idx % 2 === 0 ? 1 : -1;
  const amp = Math.min(13, Math.max(7, dist * 0.22));
  const c1 = {
    x: h.x + dx * 0.32 + nx * side * amp,
    y: h.y + dy * 0.32 + ny * side * amp,
  };
  const c2 = {
    x: h.x + dx * 0.68 - nx * side * amp,
    y: h.y + dy * 0.68 - ny * side * amp,
  };
  const pathD = `M ${h.x.toFixed(2)} ${h.y.toFixed(2)} C ${c1.x.toFixed(2)} ${c1.y.toFixed(2)}, ${c2.x.toFixed(2)} ${c2.y.toFixed(2)}, ${t.x.toFixed(2)} ${t.y.toFixed(2)}`;
  // Orient viper head slightly away from neck vector (looking toward victim!)
  const neckAngle = Math.atan2(h.y - c1.y, h.x - c1.x);
  return {
    headTile,
    tailTile,
    h,
    c1,
    c2,
    t,
    pathD,
    headAngleDeg: (neckAngle * 180) / Math.PI,
  };
}

/** Samples exact point along cubic Bezier at t ∈ [0,1] for realistic snake-slide physics */
export function sampleCubicBezier(spec: SnakeCurveSpec, u: number): { x: number; y: number } {
  const inv = 1 - u;
  const x =
    inv * inv * inv * spec.h.x +
    3 * inv * inv * u * spec.c1.x +
    3 * inv * u * u * spec.c2.x +
    u * u * u * spec.t.x;
  const y =
    inv * inv * inv * spec.h.y +
    3 * inv * inv * u * spec.c1.y +
    3 * inv * u * u * spec.c2.y +
    u * u * u * spec.t.y;
  return { x, y };
}

interface SnakesBoardArtProps {
  riskMode: SnakesRiskMode;
  activeSnakeHead: number | null;
  activeLadderBase: number | null;
}

export const SnakesBoardArt: React.FC<SnakesBoardArtProps> = ({
  riskMode,
  activeSnakeHead,
  activeLadderBase,
}) => {
  const board = SNAKES_BOARDS[riskMode];
  const snakePalette =
    riskMode === 'inferno'
      ? { body: '#ef4444', dark: '#450a0a', stripe: '#fde047', glow: '#f87171', eye: '#fef08a' }
      : riskMode === 'viper'
        ? { body: '#f97316', dark: '#431407', stripe: '#a3e635', glow: '#fb923c', eye: '#fef08a' }
        : { body: '#10b981', dark: '#052e16', stripe: '#fef08a', glow: '#34d399', eye: '#fb7185' };

  const snakeEntries = Object.entries(board.snakes) as [string, number][];

  return (
    <svg
      viewBox="0 0 100 100"
      className="pointer-events-none absolute inset-1.5 w-[calc(100%-12px)] h-[calc(100%-12px)] z-10 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sn_gold_rail" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
        <linearGradient id="sn_rung_grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>

      {/* ─── ARTISAN 3D GOLDEN LADDERS ─── */}
      {(Object.entries(board.ladders) as [string, number][]).map(([fromStr, toTile]) => {
        const fromTile = Number(fromStr);
        const isActive = activeLadderBase === fromTile;
        const a = tileToPercentCenter(fromTile);
        const b = tileToPercentCenter(toTile);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * 1.65;
        const ny = (dx / len) * 1.65;
        const rungs = Math.max(4, Math.floor(len / 4.8));

        return (
          <g key={`ld_${fromStr}`} opacity={isActive ? 1 : 0.94}>
            {/* Ground elevation drop shadow */}
            <line
              x1={a.x + 0.6}
              y1={a.y + 0.8}
              x2={b.x + 0.6}
              y2={b.y + 0.8}
              stroke="#000000"
              strokeWidth="4.4"
              strokeLinecap="round"
              opacity="0.48"
            />
            {/* Ambient / active energy beam */}
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={isActive ? '#fef08a' : '#f2b824'}
              strokeWidth={isActive ? '5.6' : '3.8'}
              strokeLinecap="round"
              opacity={isActive ? 0.55 : 0.14}
            />
            {/* Metallic brass rungs */}
            {Array.from({ length: rungs }, (_, r) => {
              const u = (r + 1) / (rungs + 1);
              const rx = a.x + dx * u;
              const ry = a.y + dy * u;
              return (
                <g key={r}>
                  <line
                    x1={rx - nx}
                    y1={ry - ny}
                    x2={rx + nx}
                    y2={ry + ny}
                    stroke="#451a03"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1={rx - nx}
                    y1={ry - ny}
                    x2={rx + nx}
                    y2={ry + ny}
                    stroke="url(#sn_rung_grad)"
                    strokeWidth="0.72"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
            {/* Left & Right 3D tubular rails */}
            <line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="#451a03" strokeWidth="1.55" strokeLinecap="round" />
            <line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="url(#sn_gold_rail)" strokeWidth="0.95" strokeLinecap="round" />
            <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="#451a03" strokeWidth="1.55" strokeLinecap="round" />
            <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="url(#sn_gold_rail)" strokeWidth="0.95" strokeLinecap="round" />
            {/* Animated ascending plasma sheen */}
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#fef9c3"
              strokeWidth={isActive ? '1.35' : '0.65'}
              strokeDasharray="3 6"
              strokeLinecap="round"
              opacity={isActive ? 0.95 : 0.6}
              className="anim-sn-ladder-flow"
            />
            {/* Riveted brass end caps */}
            <circle cx={a.x - nx} cy={a.y - ny} r="0.85" fill="#fef08a" stroke="#78350f" strokeWidth="0.25" />
            <circle cx={a.x + nx} cy={a.y + ny} r="0.85" fill="#fef08a" stroke="#78350f" strokeWidth="0.25" />
            <circle cx={b.x - nx} cy={b.y - ny} r="0.85" fill="#fef08a" stroke="#78350f" strokeWidth="0.25" />
            <circle cx={b.x + nx} cy={b.y + ny} r="0.85" fill="#fef08a" stroke="#78350f" strokeWidth="0.25" />
          </g>
        );
      })}

      {/* ─── ARTISAN BIOLUMINESCENT VIPER SNAKES ─── */}
      {snakeEntries.map(([headStr, tailTile], idx) => {
        const headTile = Number(headStr);
        const spec = buildSnakeCurve(headTile, tailTile, idx);
        const isActive = activeSnakeHead === headTile;

        return (
          <g key={`sn_${headStr}`} className={isActive ? 'anim-sn-flash' : undefined}>
            {/* Ground shadow */}
            <path
              d={spec.pathD}
              fill="none"
              stroke="#000000"
              strokeWidth="3.9"
              strokeLinecap="round"
              opacity="0.45"
              transform="translate(0.5 0.7)"
            />
            {/* Soft neon underglow */}
            <path
              d={spec.pathD}
              fill="none"
              stroke={snakePalette.glow}
              strokeWidth={isActive ? '5.4' : '3.6'}
              strokeLinecap="round"
              opacity={isActive ? 0.52 : 0.16}
            />
            {/* Armored outer body silhouette */}
            <path
              d={spec.pathD}
              fill="none"
              stroke={snakePalette.dark}
              strokeWidth="2.95"
              strokeLinecap="round"
            />
            {/* Main rich scaled viper body */}
            <path
              d={spec.pathD}
              fill="none"
              stroke={snakePalette.body}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {/* Dorsal diamond scale pattern */}
            <path
              d={spec.pathD}
              fill="none"
              stroke={snakePalette.stripe}
              strokeWidth="0.72"
              strokeDasharray="1.1 2.2"
              strokeLinecap="round"
              opacity="0.82"
            />
            {/* Glossy spine specular line */}
            <path
              d={spec.pathD}
              fill="none"
              stroke="#ffffff"
              strokeWidth="0.32"
              strokeLinecap="round"
              opacity="0.45"
            />

            {/* Pulsing danger aura around snake head */}
            <circle
              cx={spec.h.x}
              cy={spec.h.y}
              r="3.2"
              fill={snakePalette.glow}
              className="anim-sn-danger"
            />

            {/* Oriented Sculpted Triangular Viper Head + Flickering Forked Tongue */}
            <g transform={`translate(${spec.h.x.toFixed(2)} ${spec.h.y.toFixed(2)}) rotate(${spec.headAngleDeg.toFixed(1)})`}>
              {/* Forked flicking tongue */}
              <path
                d="M 2.6 0 L 4.4 0 L 5.2 -0.65 M 4.4 0 L 5.2 0.65"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="0.35"
                strokeLinecap="round"
                className="anim-sn-tongue"
                style={{ animationDelay: `${idx * 0.45}s` }}
              />
              {/* Triangular head */}
              <path
                d="M 2.9 0 L -1.2 -2.15 L -2.3 0 L -1.2 2.15 Z"
                fill={snakePalette.body}
                stroke={snakePalette.dark}
                strokeWidth="0.5"
                strokeLinejoin="round"
              />
              {/* Brow scale highlight */}
              <path d="M 1.7 0 L -0.9 -1.1 L -1.3 0 L -0.9 1.1 Z" fill={snakePalette.stripe} opacity="0.35" />
              {/* Glowing slit-pupil eyes */}
              <circle cx="0.6" cy="-0.85" r="0.62" fill={snakePalette.eye} />
              <circle cx="0.6" cy="0.85" r="0.62" fill={snakePalette.eye} />
              <ellipse cx="0.72" cy="-0.85" rx="0.2" ry="0.45" fill="#09090b" />
              <ellipse cx="0.72" cy="0.85" rx="0.2" ry="0.45" fill="#09090b" />
            </g>

            {/* Tapered tail tip */}
            <circle cx={spec.t.x} cy={spec.t.y} r="0.9" fill={snakePalette.stripe} stroke={snakePalette.dark} strokeWidth="0.3" />
          </g>
        );
      })}
    </svg>
  );
};
