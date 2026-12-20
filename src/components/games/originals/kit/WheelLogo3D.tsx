import React, { useState } from 'react';
import type { WheelSegment } from '../../../../utils/payoutMath';

interface WheelLogo3DProps {
  angle: number;
  logoSpinCount: number;
  spinning: boolean;
  lastMult: number | null;
  segments: WheelSegment[];
  history: number[];
}

function EmblemFace({ idSuffix }: { idSuffix: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className="w-full h-full block"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`hd3d-tile-${idSuffix}`} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#26221C" />
          <stop offset="48%" stopColor="#12100E" />
          <stop offset="100%" stopColor="#090807" />
        </linearGradient>
        <linearGradient id={`hd3d-rim-${idSuffix}`} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(244, 180, 26, 0.55)" />
          <stop offset="50%" stopColor="rgba(242, 100, 25, 0.2)" />
          <stop offset="100%" stopColor="rgba(211, 47, 47, 0.45)" />
        </linearGradient>
        <linearGradient id={`hd3d-crimson-${idSuffix}`} x1="22" y1="22" x2="50" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F44336" />
          <stop offset="52%" stopColor="#D32F2F" />
          <stop offset="100%" stopColor="#8E1A1A" />
        </linearGradient>
        <linearGradient id={`hd3d-amber-${idSuffix}`} x1="60" y1="14" x2="60" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE066" />
          <stop offset="45%" stopColor="#F4B41A" />
          <stop offset="100%" stopColor="#B87A00" />
        </linearGradient>
        <linearGradient id={`hd3d-orange-${idSuffix}`} x1="72" y1="24" x2="98" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF8A3D" />
          <stop offset="52%" stopColor="#F26419" />
          <stop offset="100%" stopColor="#A63400" />
        </linearGradient>
        <filter id={`hd3d-emboss-${idSuffix}`} x="-12%" y="-12%" width="124%" height="124%">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.65" />
        </filter>
      </defs>

      {/* Rounded Matte Obsidian Tile Base */}
      <rect x="3" y="3" width="114" height="114" rx="26" fill={`url(#hd3d-tile-${idSuffix})`} />
      <rect
        x="4"
        y="4"
        width="112"
        height="112"
        rx="25"
        stroke={`url(#hd3d-rim-${idSuffix})`}
        strokeWidth="2.2"
      />
      {/* Inner Bevel Highlight */}
      <rect
        x="9"
        y="9"
        width="102"
        height="102"
        rx="21"
        stroke="rgba(255,255,255,0.06)"
        strokeWidth="1"
      />

      {/* Sculpted 3D Emblem Group */}
      <g filter={`url(#hd3d-emboss-${idSuffix})`} transform="scale(1.875)">
        {/* Left Crimson G-hex wing */}
        <path
          d="M25.5 14.5L13 21.8V42.2L25.5 49.5V35.2H20.8V31.2H25.5V23.8L18.4 27.9V36.1L22.5 38.5V42.8L17.2 39.7V24.3L25.5 19.5V14.5Z"
          fill={`url(#hd3d-crimson-${idSuffix})`}
        />
        <path
          d="M25.5 14.5L13 21.8L17.2 24.3L25.5 19.5V14.5Z"
          fill="rgba(255,255,255,0.2)"
        />

        {/* Center Golden Amber Hourglass */}
        <path d="M32 10.5L36.2 13.8V18.8H27.8V13.8L32 10.5Z" fill={`url(#hd3d-amber-${idSuffix})`} />
        <path d="M32 53.5L27.8 50.2V45.2H36.2V50.2L32 53.5Z" fill={`url(#hd3d-amber-${idSuffix})`} />
        <path
          d="M27.6 20.6H36.4V23.4L33.5 30.8V33.2L36.4 40.6V43.4H27.6V40.6L30.5 33.2V30.8L27.6 23.4V20.6ZM30.2 23.2L32 27.9L33.8 23.2H30.2ZM32 36.1L30.2 40.8H33.8L32 36.1Z"
          fill={`url(#hd3d-amber-${idSuffix})`}
        />
        <path
          d="M32 10.5L36.2 13.8H27.8L32 10.5Z"
          fill="rgba(255,255,255,0.38)"
        />

        {/* Right Burnt Orange D-hex wing */}
        <path
          d="M38.5 14.5V19.5L46.8 24.3V39.7L38.5 44.5V49.5L51 42.2V21.8L38.5 14.5ZM38.5 23.8V40.2L43.2 37.5V26.5L38.5 23.8Z"
          fill={`url(#hd3d-orange-${idSuffix})`}
        />
        <path
          d="M38.5 14.5V19.5L46.8 24.3L51 21.8L38.5 14.5Z"
          fill="rgba(255,255,255,0.22)"
        />
      </g>
    </svg>
  );
}

const EXTRUSION_LAYERS = Array.from({ length: 10 }, (_, i) => -10 + i * 2);

export function WheelLogo3D({
  angle,
  logoSpinCount,
  spinning,
  lastMult,
  segments,
  history,
}: WheelLogo3DProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (spinning) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 22, ry: px * 26 });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const logoRotY = logoSpinCount * 1800 + (spinning ? 0 : tilt.ry);
  const logoRotX = spinning ? 10 : tilt.rx;

  const isWin = lastMult !== null && lastMult >= 1;
  const isLoss = lastMult !== null && lastMult === 0;

  return (
    <div className="flex flex-col items-center gap-6 select-none w-full">
      {/* Main 3D Stage Container */}
      <div
        className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center"
        style={{ perspective: '1100px' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Ambient Pulsing Floor Glow */}
        <div
          className="absolute inset-4 rounded-full pointer-events-none transition-all duration-500"
          style={{
            background: isLoss && !spinning
              ? 'radial-gradient(circle, rgba(211,47,47,0.28) 0%, rgba(211,47,47,0.06) 52%, transparent 72%)'
              : isWin && !spinning
              ? 'radial-gradient(circle, rgba(244,180,26,0.34) 0%, rgba(242,100,25,0.12) 48%, transparent 74%)'
              : 'radial-gradient(circle, rgba(244,180,26,0.22) 0%, rgba(124,58,237,0.09) 50%, transparent 74%)',
          }}
        />

        {/* Top Pointer Ticker aligned to outer thin multiplier halo */}
        <div
          className={`w-0 h-0 border-l-[10px] border-r-[10px] border-t-[16px] border-l-transparent border-r-transparent absolute -top-1 z-20 drop-shadow-lg ${
            spinning ? 'hd-ticker-wobble' : ''
          }`}
          style={{ borderTopColor: 'var(--hd-amber)' }}
        />

        {/* Subtle Outer Segmented Outcome Halo Ring */}
        <div
          className="absolute inset-2 sm:inset-3 rounded-full pointer-events-none"
          style={{
            transform: `rotate(${angle}deg)`,
            transition: 'transform 2200ms cubic-bezier(0.12, 0.85, 0.18, 1)',
            background: `conic-gradient(${segments
              .map((seg, i) => {
                const start = (i / segments.length) * 360;
                const end = ((i + 1) / segments.length) * 360;
                const color =
                  seg.tone === 'crimson'
                    ? '#E53935'
                    : seg.tone === 'orange'
                    ? '#F26419'
                    : seg.tone === 'amber'
                    ? '#F4B41A'
                    : seg.tone === 'neutral'
                    ? '#6B6052'
                    : '#24201B';
                return `${color} ${start}deg ${end - 1.2}deg, #0E0D0B ${end - 1.2}deg ${end}deg`;
              })
              .join(', ')})`,
            WebkitMaskImage: 'radial-gradient(transparent 62%, black 63%, black 70%, transparent 71%)',
            maskImage: 'radial-gradient(transparent 62%, black 63%, black 70%, transparent 71%)',
            opacity: spinning ? 0.95 : 0.78,
          }}
        />

        {/* 3D Extruded Rotating HourDrop Emblem Medallion */}
        <div
          className={`relative w-40 h-40 sm:w-44 sm:h-44 ${!spinning ? 'hd-float-3d' : ''}`}
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${logoRotX}deg) rotateY(${logoRotY}deg)`,
            transition: spinning
              ? 'transform 2200ms cubic-bezier(0.12, 0.85, 0.18, 1)'
              : 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Extrusion Depth Slices (Physical Bevel Thickness) */}
          {EXTRUSION_LAYERS.map((z) => (
            <div
              key={z}
              className="absolute inset-0 rounded-[34px] pointer-events-none"
              style={{
                transform: `translateZ(${z}px)`,
                background:
                  z === -10 || z === 8
                    ? 'linear-gradient(135deg, #F4B41A 0%, #8C3B00 50%, #D32F2F 100%)'
                    : '#1C1814',
                border: '1px solid rgba(244, 180, 26, 0.18)',
              }}
            />
          ))}

          {/* Back Sculpted Face */}
          <div
            className="absolute inset-0 rounded-[34px] overflow-hidden shadow-2xl"
            style={{
              transform: 'rotateY(180deg) translateZ(12px)',
              backfaceVisibility: 'hidden',
            }}
          >
            <EmblemFace idSuffix="back" />
            <div className="hd-logo-sheen pointer-events-none absolute inset-0" />
          </div>

          {/* Front Sculpted Face */}
          <div
            className="absolute inset-0 rounded-[34px] overflow-hidden shadow-2xl"
            style={{
              transform: 'translateZ(12px)',
              backfaceVisibility: 'hidden',
              boxShadow: isWin && !spinning
                ? '0 20px 50px rgba(244, 180, 26, 0.32), 0 0 24px rgba(242, 100, 25, 0.25)'
                : isLoss && !spinning
                ? '0 20px 50px rgba(211, 47, 47, 0.3)'
                : '0 22px 45px rgba(0, 0, 0, 0.75)',
            }}
          >
            <EmblemFace idSuffix="front" />
            <div className="hd-logo-sheen pointer-events-none absolute inset-0" />
          </div>
        </div>
      </div>

      {/* Live Multiplier Outcome Readout Beneath 3D Logo */}
      <div className="text-center space-y-1 min-h-[54px]">
        <p
          key={lastMult !== null && !spinning ? String(lastMult) : 'wheel3d'}
          className={`font-mono text-4xl font-bold ${
            !spinning && lastMult !== null ? 'hd-pop-in' : ''
          }`}
          style={{
            color: spinning
              ? 'var(--hd-text-secondary)'
              : lastMult === null
              ? 'var(--hd-text)'
              : lastMult === 0
              ? 'var(--hd-crimson-bright)'
              : 'var(--hd-amber)',
          }}
        >
          {spinning ? 'Spinning…' : lastMult === null ? 'Ready' : `${lastMult}x`}
        </p>
        <p className="text-xs font-mono" style={{ color: 'var(--hd-text-muted)' }}>
          {spinning
            ? '3D emblem spinning across provably-fair outcome ring'
            : lastMult === null
            ? 'Move cursor over the 3D emblem or press Spin below'
            : lastMult >= 1
            ? 'Winning segment aligned at top pointer'
            : 'Missed multiplier segment — spin again'}
        </p>
      </div>

      {/* Recent Spin History */}
      {history.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2 text-xs font-mono">
          {history.map((m, i) => (
            <span
              key={`${i}-${m}`}
              className={`px-2.5 py-1 rounded-md border ${
                i === 0 ? 'hd-pop-in font-bold' : ''
              }`}
              style={{
                backgroundColor:
                  m >= 1 ? 'rgba(244, 180, 26, 0.14)' : 'rgba(21, 20, 18, 0.7)',
                borderColor:
                  m >= 1 ? 'rgba(244, 180, 26, 0.45)' : 'var(--hd-border)',
                color: m >= 1 ? 'var(--hd-amber)' : 'var(--hd-text-muted)',
              }}
            >
              {m}x
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
