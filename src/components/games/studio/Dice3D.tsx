import React from 'react';

interface Dice3DProps {
  value: number; // 1..6
  rolling?: boolean;
  accent?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PIP_MAP: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling = false,
  accent = '#f2b824',
  size = 'md',
}) => {
  const safeVal = Math.max(1, Math.min(6, value || 1));
  const pips = PIP_MAP[safeVal] ?? PIP_MAP[1];
  const dim = size === 'sm' ? 'w-11 h-11' : size === 'lg' ? 'w-16 h-16' : 'w-14 h-14';

  return (
    <div
      className={`${dim} rounded-2xl border-2 relative flex items-center justify-center shadow-xl transition-transform ${
        rolling ? 'anim-dice-tumble' : 'anim-keno-pop'
      }`}
      style={{
        background: 'linear-gradient(145deg, #fffdf7 0%, #f1e8d3 65%, #d6c5a3 100%)',
        borderColor: accent,
        boxShadow: `0 8px 22px -6px rgba(0,0,0,0.75), 0 0 18px -4px ${accent}77, inset 0 2px 3px rgba(255,255,255,0.85)`,
      }}
      data-testid="dice-3d"
      data-value={safeVal}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full p-1" aria-label={`Dice showing ${safeVal}`}>
        {pips.map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r="9.5"
            fill={safeVal === 6 ? '#c8372d' : '#14161c'}
          />
        ))}
      </svg>
    </div>
  );
};
