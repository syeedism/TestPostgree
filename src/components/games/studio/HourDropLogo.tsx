import React from 'react';

interface HourDropLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

/**
 * Rich animated HourDrop Studio mechanical hexagon crest matching the uploaded
 * intro logo video (crimson H-wing, golden center hourglass, orange D-wing,
 * spinning cyan plasma core ring, falling gold droplet, and rotating micro-gears).
 */
export const HourDropLogo: React.FC<HourDropLogoProps> = ({
  size = 38,
  showWordmark = false,
  className = '',
}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        className="shrink-0 overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hdRedWing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="55%" stopColor="#c8372d" />
            <stop offset="100%" stopColor="#7f1d1d" />
          </linearGradient>
          <linearGradient id="hdGoldCore" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f2b824" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="hdOrangeWing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="55%" stopColor="#e26a2c" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>
          <radialGradient id="hdPlasmaGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#0ea5e9" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
          </radialGradient>
          <clipPath id="hdHexClip">
            <polygon points="60,6 108,33 108,87 60,114 12,87 12,33" />
          </clipPath>
        </defs>

        {/* Outer metallic bevel hexagon */}
        <polygon
          points="60,4 110,32 110,88 60,116 10,88 10,32"
          fill="#101216"
          stroke="#f2b824"
          strokeWidth="2.5"
          strokeOpacity="0.55"
        />

        {/* Ambient cyan plasma core behind mechanical gears */}
        <circle cx="60" cy="60" r="34" fill="url(#hdPlasmaGlow)" className="hd-logo-pulse" />

        {/* Subtle rotating internal steel gear ring */}
        <g className="hd-logo-spin-slow" style={{ transformOrigin: '60px 60px' }}>
          <circle cx="60" cy="60" r="36" fill="none" stroke="#64748b" strokeWidth="3" strokeDasharray="7 5" opacity="0.55" />
        </g>

        {/* Orbiting electric cyan gyro ring */}
        <g className="hd-logo-spin-rev" style={{ transformOrigin: '60px 60px' }}>
          <ellipse cx="60" cy="60" rx="28" ry="12" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="18 8" opacity="0.85" />
        </g>

        {/* Left Crimson Geometric Wing */}
        <path
          d="M16 36 L44 20 L44 48 L30 56 L30 64 L44 72 L44 100 L16 84 Z"
          fill="url(#hdRedWing)"
          stroke="#1a0908"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Right Burnt Orange Geometric Wing */}
        <path
          d="M104 36 L76 20 L76 48 L90 56 L90 64 L76 72 L76 100 L104 84 Z"
          fill="url(#hdOrangeWing)"
          stroke="#1f0c05"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Center Golden Hourglass Pillar */}
        <path
          d="M47 18 L60 11 L73 18 L73 42 L62 58 L62 62 L73 78 L73 102 L60 109 L47 102 L47 78 L58 62 L58 58 L47 42 Z"
          fill="url(#hdGoldCore)"
          stroke="#211604"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Hollow Hourglass Chambers */}
        <polygon points="52,25 68,25 60,51" fill="#18120a" opacity="0.88" />
        <polygon points="52,95 68,95 60,69" fill="#18120a" opacity="0.88" />
        {/* Upper gold sand pool */}
        <polygon points="54,32 66,32 60,48" fill="#fef08a" />
        {/* Lower gold sand cone */}
        <polygon points="54,93 66,93 60,81" fill="#f59e0b" />
        {/* Animated falling liquid gold droplet */}
        <circle cx="60" cy="60" r="2.6" fill="#fef08a" className="hd-logo-drop" />

        {/* Glossy diagonal sheen sweep clipped to hexagon */}
        <g clipPath="url(#hdHexClip)" opacity="0.35">
          <rect x="-40" y="0" width="24" height="140" fill="#ffffff" transform="rotate(24 60 60)" className="hd-logo-sheen" />
        </g>
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-2xl font-extrabold tracking-tight text-white flex items-baseline">
            <span className="text-[#f2b824]">Hour</span>
            <span className="text-white">Drop</span>
          </span>
          <span className="text-[10px] font-semibold tracking-[0.26em] text-slate-400 mt-0.5">
            STUDIO
          </span>
        </div>
      )}
    </div>
  );
};
