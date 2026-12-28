import React from 'react';
import { OriginalGameMeta } from '../shared/catalog.ts';

interface PosterTheme {
  bg: string;
  glow: string;
  coins?: boolean;
  sparkle?: boolean;
  svg: React.ReactNode;
}

const Coin: React.FC<{ cx: number; cy: number; r?: number; rot?: number }> = ({
  cx,
  cy,
  r = 12,
  rot = -18,
}) => (
  <g transform={`translate(${cx} ${cy}) rotate(${rot})`}>
    <ellipse cx="0" cy="2" rx={r} ry={r * 0.78} fill="#b45309" />
    <ellipse cx="0" cy="0" rx={r} ry={r * 0.78} fill="url(#bcCoin)" stroke="#fef08a" strokeWidth="1.5" />
    <ellipse cx="0" cy="0" rx={r * 0.65} ry={r * 0.48} fill="none" stroke="#ca8a04" strokeWidth="1.2" />
    <polygon points={`0,${-r * 0.34} ${r * 0.2},0 0,${r * 0.34} ${-r * 0.2},0`} fill="#fef08a" opacity="0.85" />
  </g>
);

const Sparkle: React.FC<{ x: number; y: number; s?: number; color?: string }> = ({
  x,
  y,
  s = 9,
  color = '#ffffff',
}) => (
  <path
    d={`M${x} ${y - s} Q${x + s * 0.14} ${y - s * 0.14} ${x + s} ${y} Q${x + s * 0.14} ${y + s * 0.14} ${x} ${y + s} Q${x - s * 0.14} ${y + s * 0.14} ${x - s} ${y} Q${x - s * 0.14} ${y - s * 0.14} ${x} ${y - s} Z`}
    fill={color}
    opacity="0.92"
  />
);

const MultPill: React.FC<{
  x: number;
  y: number;
  w?: number;
  label: string;
  bg: string;
  textColor?: string;
  stroke?: string;
  rot?: number;
}> = ({ x, y, w = 54, label, bg, textColor = '#ffffff', stroke = 'rgba(255,255,255,0.6)', rot = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot})`}>
    <rect x={-w / 2} y="-12" width={w} height="24" rx="12" fill="rgba(0,0,0,0.22)" transform="translate(0 3)" />
    <rect x={-w / 2} y="-12" width={w} height="24" rx="12" fill={bg} stroke={stroke} strokeWidth="1.6" />
    <text
      x="0"
      y="4.5"
      textAnchor="middle"
      fill={textColor}
      fontSize="12"
      fontWeight="900"
      fontFamily="Outfit, Plus Jakarta Sans, sans-serif"
    >
      {label}
    </text>
  </g>
);

function getPosterTheme(slug: string): PosterTheme {
  switch (slug) {
    case 'crash':
      return {
        bg: 'linear-gradient(160deg, #d946ef 0%, #9333ea 52%, #6d28d9 100%)',
        glow: 'rgba(253, 224, 71, 0.55)',
        svg: (
          <g>
            {/* Dynamic light swoosh */}
            <path d="M16 146 Q68 118 112 72" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="22" strokeLinecap="round" />
            <path d="M16 146 Q68 118 112 72" fill="none" stroke="#f5d0fe" strokeWidth="10" strokeLinecap="round" />
            {/* Starburst explosion */}
            <polygon points="108,24 120,60 158,40 134,74 176,82 132,96 154,132 114,108 100,146 92,108 54,126 76,92 40,76 80,68 64,34 98,58" fill="#ffffff" />
            <circle cx="108" cy="82" r="24" fill="#fde047" />
            <circle cx="108" cy="82" r="14" fill="#ffffff" />
            {/* Rocket silhouette exiting */}
            <g transform="translate(120 64) rotate(-38)">
              <path d="M-12 22 C-12 -2 0 -24 0 -24 C0 -24 12 -2 12 22 Z" fill="url(#bcWhite)" stroke="#6b21a8" strokeWidth="2" />
              <circle cx="0" cy="0" r="4.5" fill="#38bdf8" />
            </g>
            <Coin cx={46} cy={56} r={14} rot={-22} />
            <Coin cx={148} cy={128} r={15} rot={20} />
            <Coin cx={38} cy={112} r={10} rot={-12} />
            <Sparkle x={156} y={40} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'wheel':
      return {
        bg: 'linear-gradient(160deg, #38bdf8 0%, #2563eb 54%, #1d4ed8 100%)',
        glow: 'rgba(125, 211, 252, 0.55)',
        svg: (
          <g>
            <circle cx="100" cy="84" r="62" fill="rgba(15,23,42,0.22)" transform="translate(0 6)" />
            <circle cx="100" cy="84" r="59" fill="#0f172a" stroke="#e0f2fe" strokeWidth="4" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#22c55e" strokeWidth="10" strokeDasharray="34 290" strokeDashoffset="0" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#38bdf8" strokeWidth="10" strokeDasharray="48 276" strokeDashoffset="-36" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#a855f7" strokeWidth="10" strokeDasharray="42 282" strokeDashoffset="-86" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#facc15" strokeWidth="10" strokeDasharray="48 276" strokeDashoffset="-130" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#f43f5e" strokeWidth="10" strokeDasharray="42 282" strokeDashoffset="-180" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#f97316" strokeWidth="10" strokeDasharray="46 278" strokeDashoffset="-224" />
            <circle cx="100" cy="84" r="52" fill="none" stroke="#4ade80" strokeWidth="10" strokeDasharray="50 274" strokeDashoffset="-272" />
            <circle cx="100" cy="84" r="42" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2" />
            {/* Teardrop pointer */}
            <path d="M100 44 C100 44 84 26 84 18 A16 16 0 1 1 116 18 C116 26 100 44 100 44 Z" fill="#facc15" stroke="#ffffff" strokeWidth="2.5" />
            <circle cx="100" cy="18" r="5" fill="#78350f" />
            <MultPill x={48} y={66} w={54} label="39.6×" bg="#a855f7" rot={-12} />
            <MultPill x={100} y={89} w={68} label="49.50×" bg="#1e40af" stroke="#7dd3fc" />
            <MultPill x={144} y={118} w={56} label="19.8×" bg="#16a34a" rot={-8} />
          </g>
        ),
      };

    case 'mines':
      return {
        bg: 'linear-gradient(160deg, #a855f7 0%, #7c3aed 54%, #6d28d9 100%)',
        glow: 'rgba(245, 208, 254, 0.55)',
        svg: (
          <g>
            {/* Fluffy cloud burst */}
            <ellipse cx="70" cy="108" rx="34" ry="24" fill="#f8fafc" opacity="0.92" />
            <ellipse cx="128" cy="106" rx="36" ry="24" fill="#f1f5f9" opacity="0.92" />
            <ellipse cx="98" cy="96" rx="44" ry="30" fill="#ffffff" />
            {/* Sparks */}
            <polygon points="84,48 92,16 100,48 112,24 106,52" fill="#fde047" />
            {/* Glossy dark bomb */}
            <circle cx="102" cy="82" r="32" fill="url(#bcDarkSphere)" stroke="#c4b5fd" strokeWidth="2.5" />
            <ellipse cx="91" cy="68" rx="9" ry="13" fill="rgba(255,255,255,0.28)" transform="rotate(-24 91 68)" />
            <rect x="93" y="46" width="18" height="10" rx="3" fill="#475569" stroke="#fde047" strokeWidth="1.5" />
            <path d="M102 46 Q106 32 120 26" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" />
            <Sparkle x={122} y={24} s={10} color="#fef08a" />
            {/* Skull emblem */}
            <circle cx="102" cy="82" r="14" fill="#fef08a" />
            <circle cx="97" cy="80" r="3" fill="#312e81" />
            <circle cx="107" cy="80" r="3" fill="#312e81" />
            <rect x="97" y="90" width="10" height="5" rx="2" fill="#fef08a" />
            {/* Purple & emerald gems */}
            <polygon points="48,108 68,120 56,144 36,130" fill="url(#bcEmerald)" stroke="#d1fae5" strokeWidth="1.5" />
            <polygon points="152,102 170,118 156,142 136,124" fill="#e879f9" stroke="#fae8ff" strokeWidth="1.5" />
            <Sparkle x={42} y={56} s={8} color="#fde047" />
          </g>
        ),
      };

    case 'dice':
      return {
        bg: 'linear-gradient(160deg, #22c55e 0%, #16a34a 55%, #15803d 100%)',
        glow: 'rgba(187, 247, 208, 0.5)',
        svg: (
          <g>
            {/* White die */}
            <g transform="translate(66 84) rotate(-14)">
              <rect x="-32" y="-32" width="64" height="64" rx="15" fill="url(#bcWhite)" stroke="#d1fae5" strokeWidth="2.5" />
              <circle cx="-14" cy="-14" r="5" fill="#1e293b" />
              <circle cx="14" cy="-14" r="5" fill="#1e293b" />
              <circle cx="0" cy="0" r="5" fill="#1e293b" />
              <circle cx="-14" cy="14" r="5" fill="#1e293b" />
              <circle cx="14" cy="14" r="5" fill="#1e293b" />
            </g>
            {/* Glossy emerald die */}
            <g transform="translate(128 88) rotate(12)">
              <rect x="-34" y="-34" width="68" height="68" rx="16" fill="url(#bcEmerald)" stroke="#bbf7d0" strokeWidth="2.5" />
              <circle cx="-14" cy="-14" r="5.5" fill="#ffffff" />
              <circle cx="14" cy="-14" r="5.5" fill="#ffffff" />
              <circle cx="-14" cy="14" r="5.5" fill="#ffffff" />
              <circle cx="14" cy="14" r="5.5" fill="#ffffff" />
              <circle cx="0" cy="0" r="5.5" fill="#fde047" />
            </g>
            <Coin cx={102} cy={38} r={12} rot={-22} />
            <Coin cx={112} cy={136} r={14} rot={18} />
            <Sparkle x={40} y={44} s={8} color="#fef08a" />
            <Sparkle x={162} y={46} s={7} color="#ffffff" />
          </g>
        ),
      };

    case 'plinko':
      return {
        bg: 'linear-gradient(160deg, #2dd4bf 0%, #0d9488 55%, #0f766e 100%)',
        glow: 'rgba(153, 246, 228, 0.55)',
        svg: (
          <g>
            {/* Glowing tilted triangle board */}
            <polygon points="102,32 162,130 42,130" fill="#134e4a" stroke="#99f6e4" strokeWidth="6" strokeLinejoin="round" />
            {[0, 1, 2, 3].map((row) =>
              Array.from({ length: row + 2 }, (_, col) => {
                const cx = 102 + (col - (row + 1) / 2) * 21;
                const cy = 58 + row * 19;
                return <circle key={`${row}-${col}`} cx={cx} cy={cy} r="4.2" fill="#ffffff" />;
              })
            )}
            {/* Mint swirl ball */}
            <circle cx="62" cy="48" r="22" fill="url(#bcMintBall)" stroke="#ecfeff" strokeWidth="2.5" />
            <path d="M46 48 Q62 34 78 48 Q62 62 46 48 Z" fill="#10b981" opacity="0.65" />
            <MultPill x={48} y={96} w={50} label="2.1×" bg="#0f766e" stroke="#99f6e4" rot={-10} />
            <MultPill x={144} y={120} w={56} label="420×" bg="#2563eb" stroke="#bfdbfe" rot={8} />
            <Sparkle x={156} y={48} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'keno':
      return {
        bg: 'linear-gradient(160deg, #fde047 0%, #f59e0b 52%, #ea580c 100%)',
        glow: 'rgba(254, 249, 195, 0.65)',
        svg: (
          <g>
            {/* Subtle background grid digits */}
            <g opacity="0.22" fill="#7c2d12" fontSize="24" fontWeight="900" fontFamily="Outfit, sans-serif">
              <text x="34" y="64">1</text>
              <text x="150" y="72">8</text>
              <text x="38" y="128">3</text>
              <text x="148" y="132">9</text>
            </g>
            {/* 3D golden tile 12 */}
            <g transform="translate(100 84) rotate(-8)">
              <rect x="-38" y="-34" width="76" height="76" rx="16" fill="#b45309" transform="translate(0 7)" />
              <rect x="-38" y="-34" width="76" height="76" rx="16" fill="url(#bcCoin)" stroke="#fef9c3" strokeWidth="3" />
              <rect x="-28" y="-24" width="56" height="56" rx="11" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
              <text x="0" y="14" textAnchor="middle" fill="#ffffff" fontSize="38" fontWeight="900" fontFamily="Outfit, sans-serif">12</text>
            </g>
            <Coin cx={48} cy={46} r={14} rot={-28} />
            <Coin cx={148} cy={128} r={13} rot={20} />
            <Sparkle x={150} y={40} s={9} color="#ffffff" />
            <Sparkle x={48} y={120} s={7} color="#fef08a" />
          </g>
        ),
      };

    case 'limbo':
      return {
        bg: 'linear-gradient(160deg, #f97316 0%, #e11d48 54%, #9333ea 100%)',
        glow: 'rgba(253, 224, 71, 0.55)',
        svg: (
          <g>
            <path d="M24 134 L100 32 L176 134" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="14" strokeLinecap="round" />
            <g transform="translate(100 76) rotate(-18)">
              <path d="M-18 32 C-18 -8 0 -46 0 -46 C0 -46 18 -8 18 32 Z" fill="url(#bcWhite)" stroke="#fef08a" strokeWidth="2.5" />
              <polygon points="-18,16 -34,36 -14,32" fill="#facc15" />
              <polygon points="18,16 34,36 14,32" fill="#facc15" />
              <circle cx="0" cy="-2" r="7" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="2" />
              <polygon points="-9,32 0,58 9,32" fill="#fde047" />
            </g>
            <MultPill x={136} y={46} w={62} label="100×" bg="#facc15" textColor="#451a03" rot={8} />
            <Coin cx={44} cy={68} r={12} rot={-20} />
            <Sparkle x={156} y={102} s={9} color="#ffffff" />
          </g>
        ),
      };

    case 'slide':
      return {
        bg: 'linear-gradient(160deg, #3b82f6 0%, #1d4ed8 54%, #312e81 100%)',
        glow: 'rgba(56, 189, 248, 0.55)',
        svg: (
          <g>
            <rect x="20" y="64" width="46" height="58" rx="11" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2.5" transform="rotate(-10 43 93)" />
            <text x="43" y="99" textAnchor="middle" fill="#e0f2fe" fontSize="16" fontWeight="900" transform="rotate(-10 43 93)">2×</text>
            <rect x="134" y="64" width="46" height="58" rx="11" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2.5" transform="rotate(10 157 93)" />
            <text x="157" y="99" textAnchor="middle" fill="#e0f2fe" fontSize="16" fontWeight="900" transform="rotate(10 157 93)">5×</text>
            <rect x="69" y="46" width="62" height="78" rx="14" fill="url(#bcCoin)" stroke="#ffffff" strokeWidth="3.5" />
            <text x="100" y="94" textAnchor="middle" fill="#451a03" fontSize="24" fontWeight="900">10×</text>
            <polygon points="100,18 88,40 112,40" fill="#fde047" stroke="#ffffff" strokeWidth="2" />
            <Sparkle x={42} y={40} s={8} color="#fde047" />
          </g>
        ),
      };

    case 'chicken':
      return {
        bg: 'linear-gradient(160deg, #38bdf8 0%, #2563eb 55%, #1e3a8a 100%)',
        glow: 'rgba(253, 224, 71, 0.5)',
        svg: (
          <g>
            <rect x="0" y="114" width="200" height="36" fill="#1e293b" opacity="0.7" />
            <rect x="20" y="128" width="24" height="7" rx="3" fill="#fef08a" />
            <rect x="76" y="128" width="24" height="7" rx="3" fill="#fef08a" />
            <rect x="136" y="128" width="24" height="7" rx="3" fill="#fef08a" />
            <ellipse cx="100" cy="100" rx="34" ry="29" fill="url(#bcWhite)" />
            <circle cx="106" cy="64" r="24" fill="url(#bcWhite)" />
            <path d="M94 42 Q104 24 114 42 Q124 28 128 46" fill="#ef4444" stroke="#fecaca" strokeWidth="1.5" />
            <polygon points="128,62 150,69 128,76" fill="#f59e0b" />
            <circle cx="115" cy="60" r="4" fill="#0f172a" />
            <circle cx="116.5" cy="58.5" r="1.3" fill="#ffffff" />
            <ellipse cx="86" cy="98" rx="14" ry="19" fill="#e2e8f0" transform="rotate(-14 86 98)" />
            <Coin cx={48} cy={58} r={12} rot={-18} />
            <Sparkle x={156} y={40} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'moles':
      return {
        bg: 'linear-gradient(160deg, #4ade80 0%, #16a34a 52%, #0f766e 100%)',
        glow: 'rgba(253, 224, 71, 0.5)',
        svg: (
          <g>
            <ellipse cx="100" cy="132" rx="64" ry="16" fill="#064e3b" />
            <ellipse cx="100" cy="128" rx="54" ry="12" fill="#022c22" />
            <path d="M62 128 C62 66, 138 66, 138 128 Z" fill="#d97706" stroke="#fef08a" strokeWidth="2" />
            <path d="M74 128 C74 84, 126 84, 126 128 Z" fill="#f59e0b" />
            <circle cx="88" cy="96" r="5" fill="#1e293b" />
            <circle cx="112" cy="96" r="5" fill="#1e293b" />
            <ellipse cx="100" cy="108" rx="9" ry="6" fill="#fda4af" />
            <g transform="rotate(28 144 54)">
              <rect x="136" y="48" width="12" height="58" rx="4" fill="#92400e" />
              <rect x="116" y="22" width="52" height="32" rx="10" fill="url(#bcWhite)" stroke="#fde047" strokeWidth="2.5" />
            </g>
            <Sparkle x={48} y={54} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'darts':
      return {
        bg: 'linear-gradient(160deg, #fb7185 0%, #e11d48 52%, #9f1239 100%)',
        glow: 'rgba(254, 240, 138, 0.5)',
        svg: (
          <g>
            <circle cx="100" cy="88" r="58" fill="#0f172a" stroke="#fef08a" strokeWidth="4" />
            <circle cx="100" cy="88" r="46" fill="#ef4444" />
            <circle cx="100" cy="88" r="35" fill="#fef3c7" />
            <circle cx="100" cy="88" r="24" fill="#22c55e" />
            <circle cx="100" cy="88" r="13" fill="#fef3c7" />
            <circle cx="100" cy="88" r="6" fill="#e11d48" />
            <line x1="100" y1="88" x2="156" y2="30" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" />
            <polygon points="154,32 174,14 176,34 156,46" fill="#facc15" stroke="#ffffff" strokeWidth="1.5" />
            <Coin cx={42} cy={46} r={11} rot={-20} />
            <Sparkle x={46} y={132} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'pump':
      return {
        bg: 'linear-gradient(160deg, #f43f5e 0%, #e11d48 52%, #9333ea 100%)',
        glow: 'rgba(254, 205, 211, 0.55)',
        svg: (
          <g>
            <line x1="100" y1="118" x2="100" y2="146" stroke="#ffffff" strokeWidth="3.5" />
            <ellipse cx="100" cy="76" rx="46" ry="50" fill="url(#bcRedSphere)" stroke="#fecdd3" strokeWidth="2.5" />
            <ellipse cx="82" cy="54" rx="12" ry="18" fill="rgba(255,255,255,0.34)" transform="rotate(-18 82 54)" />
            <circle cx="144" cy="120" r="25" fill="#0f172a" stroke="#facc15" strokeWidth="4.5" />
            <line x1="144" y1="120" x2="158" y2="106" stroke="#fb7185" strokeWidth="4" strokeLinecap="round" />
            <circle cx="144" cy="120" r="4" fill="#ffffff" />
            <MultPill x={56} y={44} w={52} label="25×" bg="#facc15" textColor="#451a03" rot={-12} />
            <Sparkle x={156} y={42} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'snakes':
      return {
        bg: 'linear-gradient(160deg, #60a5fa 0%, #2563eb 52%, #4f46e5 100%)',
        glow: 'rgba(253, 224, 71, 0.5)',
        svg: (
          <g>
            <path d="M30 130 C44 68, 110 104, 120 42 C124 22, 154 24, 156 48 C158 76, 128 80, 108 80 C74 80, 62 120, 44 138" fill="none" stroke="#facc15" strokeWidth="20" strokeLinecap="round" />
            <path d="M30 130 C44 68, 110 104, 120 42 C124 22, 154 24, 156 48" fill="none" stroke="#fef9c3" strokeWidth="3.5" strokeDasharray="7 8" />
            <g transform="translate(132 114) rotate(12)">
              <rect x="-24" y="-24" width="48" height="48" rx="11" fill="url(#bcWhite)" stroke="#fde047" strokeWidth="2.5" />
              <circle cx="-10" cy="-10" r="4" fill="#1e293b" />
              <circle cx="0" cy="0" r="4" fill="#1e293b" />
              <circle cx="10" cy="10" r="4" fill="#1e293b" />
            </g>
            <Sparkle x={52} y={46} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'bars':
      return {
        bg: 'linear-gradient(160deg, #fbbf24 0%, #d97706 52%, #b91c1c 100%)',
        glow: 'rgba(254, 240, 138, 0.65)',
        svg: (
          <g>
            <polygon points="36,118 70,56 146,56 164,118" fill="url(#bcCoin)" stroke="#fef9c3" strokeWidth="3" />
            <polygon points="36,118 54,136 148,136 164,118" fill="#92400e" />
            <polygon points="74,58 142,58 128,74 88,74" fill="#ffffff" opacity="0.55" />
            <text x="106" y="102" textAnchor="middle" fill="#451a03" fontSize="22" fontWeight="900">10×</text>
            <Coin cx={48} cy={46} r={12} rot={-22} />
            <Coin cx={154} cy={48} r={11} rot={18} />
            <Sparkle x={108} y={32} s={9} color="#ffffff" />
          </g>
        ),
      };

    case 'flip':
      return {
        bg: 'linear-gradient(160deg, #fde047 0%, #eab308 50%, #ca8a04 100%)',
        glow: 'rgba(255, 255, 255, 0.65)',
        svg: (
          <g>
            <circle cx="100" cy="86" r="56" fill="#92400e" transform="translate(0 6)" />
            <circle cx="100" cy="86" r="54" fill="url(#bcCoin)" stroke="#ffffff" strokeWidth="4" />
            <circle cx="100" cy="86" r="42" fill="none" stroke="#b45309" strokeWidth="3" strokeDasharray="8 6" />
            <polygon points="100,48 111,73 138,73 116,90 124,116 100,100 76,116 84,90 62,73 89,73" fill="#78350f" opacity="0.88" />
            <Sparkle x={42} y={42} s={10} color="#ffffff" />
            <Sparkle x={160} y={50} s={8} color="#ffffff" />
          </g>
        ),
      };

    case 'blackjack':
      return {
        bg: 'linear-gradient(160deg, #fb7185 0%, #dc2626 52%, #991b1b 100%)',
        glow: 'rgba(254, 240, 138, 0.5)',
        svg: (
          <g>
            <g transform="rotate(-14 78 90)">
              <rect x="44" y="38" width="66" height="96" rx="10" fill="url(#bcWhite)" stroke="#fde047" strokeWidth="2.5" />
              <text x="58" y="61" fill="#0f172a" fontSize="19" fontWeight="900">K</text>
              <text x="77" y="100" textAnchor="middle" fill="#0f172a" fontSize="34">♠</text>
            </g>
            <g transform="rotate(12 122 92)">
              <rect x="88" y="42" width="66" height="96" rx="10" fill="#ffffff" stroke="#fecdd3" strokeWidth="2.5" />
              <text x="102" y="65" fill="#e11d48" fontSize="19" fontWeight="900">A</text>
              <text x="121" y="104" textAnchor="middle" fill="#e11d48" fontSize="36">♦</text>
            </g>
            <MultPill x={100} y={32} w={52} label="21" bg="#facc15" textColor="#451a03" />
          </g>
        ),
      };

    case 'hilo':
      return {
        bg: 'linear-gradient(160deg, #34d399 0%, #059669 55%, #047857 100%)',
        glow: 'rgba(167, 243, 208, 0.55)',
        svg: (
          <g>
            <g transform="rotate(-12 76 90)">
              <rect x="42" y="40" width="62" height="90" rx="10" fill="url(#bcWhite)" stroke="#d1fae5" strokeWidth="2" />
              <text x="56" y="62" fill="#0f172a" fontSize="17" fontWeight="900">J</text>
              <text x="73" y="98" textAnchor="middle" fill="#0f172a" fontSize="30">♣</text>
            </g>
            <g transform="rotate(10 122 92)">
              <rect x="92" y="42" width="62" height="90" rx="10" fill="#ffffff" stroke="#fef08a" strokeWidth="2.5" />
              <text x="106" y="64" fill="#e11d48" fontSize="17" fontWeight="900">A</text>
              <text x="123" y="100" textAnchor="middle" fill="#e11d48" fontSize="32">♦</text>
            </g>
            <polygon points="34,62 20,86 48,86" fill="#fde047" stroke="#ffffff" strokeWidth="2" />
            <polygon points="168,116 154,92 182,92" fill="#fb7185" stroke="#ffffff" strokeWidth="2" />
          </g>
        ),
      };

    case 'tarot':
      return {
        bg: 'linear-gradient(160deg, #c084fc 0%, #7e22ce 55%, #4c1d95 100%)',
        glow: 'rgba(253, 224, 71, 0.55)',
        svg: (
          <g>
            <rect x="34" y="42" width="54" height="82" rx="8" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2.5" transform="rotate(-14 61 83)" />
            <rect x="112" y="42" width="54" height="82" rx="8" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2.5" transform="rotate(14 139 83)" />
            <rect x="62" y="28" width="76" height="108" rx="10" fill="#fb923c" stroke="#fef08a" strokeWidth="3.5" />
            <circle cx="100" cy="76" r="22" fill="none" stroke="#fef9c3" strokeWidth="3" />
            <text x="100" y="84" textAnchor="middle" fill="#ffffff" fontSize="20" fontWeight="900">XXI</text>
            <Sparkle x={42} y={32} s={8} color="#fef08a" />
            <Sparkle x={158} y={34} s={8} color="#ffffff" />
          </g>
        ),
      };

    case 'rock-paper-scissors':
      return {
        bg: 'linear-gradient(160deg, #fb923c 0%, #ea580c 55%, #c2410c 100%)',
        glow: 'rgba(254, 240, 138, 0.5)',
        svg: (
          <g>
            <circle cx="100" cy="86" r="56" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.5)" strokeWidth="3" />
            <text x="100" y="64" textAnchor="middle" fontSize="34">✊</text>
            <text x="68" y="112" textAnchor="middle" fontSize="32">✋</text>
            <text x="132" y="112" textAnchor="middle" fontSize="32">✌️</text>
            <Sparkle x={44} y={42} s={8} color="#fef08a" />
            <Sparkle x={156} y={46} s={8} color="#ffffff" />
          </g>
        ),
      };

    case 'cases':
      return {
        bg: 'linear-gradient(160deg, #d946ef 0%, #9333ea 52%, #4f46e5 100%)',
        glow: 'rgba(253, 224, 71, 0.6)',
        svg: (
          <g>
            <polygon points="100,20 116,58 156,58 124,80 134,116 100,94 66,116 76,80 44,58 84,58" fill="#fde047" opacity="0.45" />
            <rect x="42" y="72" width="116" height="62" rx="12" fill="#4f46e5" stroke="#ffffff" strokeWidth="3" />
            <polygon points="42,72 60,36 140,36 158,72" fill="#a855f7" stroke="#fef08a" strokeWidth="2.5" />
            <rect x="84" y="66" width="32" height="22" rx="5" fill="#facc15" stroke="#ffffff" strokeWidth="2" />
            <MultPill x={100} y={48} w={56} label="25×" bg="#16a34a" stroke="#bbf7d0" />
            <Coin cx={40} cy={46} r={11} rot={-22} />
            <Coin cx={162} cy={46} r={11} rot={20} />
          </g>
        ),
      };

    case 'tower':
      return {
        bg: 'linear-gradient(160deg, #4ade80 0%, #15803d 55%, #166534 100%)',
        glow: 'rgba(253, 224, 71, 0.55)',
        svg: (
          <g>
            <polygon points="36,138 66,92 134,92 164,138" fill="#ca8a04" stroke="#fef08a" strokeWidth="2.5" />
            <ellipse cx="100" cy="74" rx="30" ry="40" fill="url(#bcWhite)" stroke="#facc15" strokeWidth="3.5" />
            <path d="M84 66 L96 80 L108 60 L118 82" fill="none" stroke="#f97316" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
            <polygon points="74,40 86,20 100,34 114,20 126,40" fill="#facc15" stroke="#ffffff" strokeWidth="2" />
            <Sparkle x={42} y={48} s={9} color="#fef08a" />
            <Sparkle x={158} y={48} s={8} color="#ffffff" />
          </g>
        ),
      };

    case 'tome-of-life':
      return {
        bg: 'linear-gradient(160deg, #a855f7 0%, #6d28d9 54%, #312e81 100%)',
        glow: 'rgba(253, 224, 71, 0.6)',
        svg: (
          <g>
            <path d="M32 50 Q66 36 100 58 Q134 36 168 50 L168 128 Q134 114 100 134 Q66 114 32 128 Z" fill="#92400e" stroke="#fde047" strokeWidth="3.5" />
            <path d="M40 56 Q70 44 100 64 L100 124 Q70 108 40 120 Z" fill="#fef3c7" />
            <path d="M160 56 Q130 44 100 64 L100 124 Q130 108 160 120 Z" fill="#fde68a" />
            <circle cx="100" cy="84" r="18" fill="#c084fc" stroke="#fef08a" strokeWidth="2.5" />
            <Sparkle x={100} y={84} s={11} color="#ffffff" />
            <Sparkle x={100} y={30} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'scarab-spin':
      return {
        bg: 'linear-gradient(160deg, #facc15 0%, #ea580c 56%, #9a3412 100%)',
        glow: 'rgba(254, 249, 195, 0.6)',
        svg: (
          <g>
            <path d="M26 92 Q56 36 100 68 Q144 36 174 92 Q136 106 100 94 Q64 106 26 92 Z" fill="url(#bcCoin)" stroke="#fef9c3" strokeWidth="2.5" />
            <ellipse cx="100" cy="88" rx="24" ry="32" fill="#0ea5e9" stroke="#fef08a" strokeWidth="3.5" />
            <circle cx="100" cy="50" r="12" fill="#facc15" stroke="#ffffff" strokeWidth="2" />
            <line x1="100" y1="62" x2="100" y2="118" stroke="#fef08a" strokeWidth="2.5" />
            <Sparkle x={42} y={40} s={8} color="#ffffff" />
            <Sparkle x={158} y={42} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'diamonds':
      return {
        bg: 'linear-gradient(160deg, #f472b6 0%, #db2777 52%, #7e22ce 100%)',
        glow: 'rgba(252, 231, 243, 0.65)',
        svg: (
          <g>
            <polygon points="100,26 146,66 100,132 54,66" fill="#ec4899" stroke="#ffffff" strokeWidth="3" />
            <polygon points="100,26 124,66 100,132 76,66" fill="#f9a8d4" opacity="0.65" />
            <polygon points="54,66 146,66 100,46" fill="#ffffff" opacity="0.45" />
            <polygon points="44,98 62,112 44,136 26,112" fill="url(#bcEmerald)" stroke="#d1fae5" strokeWidth="2" />
            <polygon points="156,98 174,112 156,136 138,112" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2" />
            <Sparkle x={100} y={24} s={10} color="#ffffff" />
            <Sparkle x={44} y={42} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'packs':
      return {
        bg: 'linear-gradient(160deg, #c026d3 0%, #7c3aed 52%, #2563eb 100%)',
        glow: 'rgba(240, 171, 252, 0.6)',
        svg: (
          <g>
            <rect x="46" y="28" width="90" height="112" rx="10" fill="url(#bcPack)" stroke="#ffffff" strokeWidth="3" transform="rotate(-10 91 84)" />
            <polygon points="90,48 102,74 130,74 108,90 116,116 90,100 64,116 72,90 50,74 78,74" fill="#fde047" transform="rotate(-10 91 84)" />
            <rect x="116" y="50" width="52" height="72" rx="8" fill="#ffffff" stroke="#e9d5ff" strokeWidth="2.5" transform="rotate(14 142 86)" />
            <circle cx="142" cy="84" r="14" fill="#f97316" transform="rotate(14 142 86)" />
            <Sparkle x={40} y={36} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'roulette':
      return {
        bg: 'linear-gradient(160deg, #10b981 0%, #059669 55%, #065f46 100%)',
        glow: 'rgba(254, 240, 138, 0.5)',
        svg: (
          <g>
            <circle cx="100" cy="86" r="60" fill="#78350f" stroke="#fde047" strokeWidth="4.5" />
            <circle cx="100" cy="86" r="46" fill="#0f172a" stroke="#ef4444" strokeWidth="14" strokeDasharray="15 13" />
            <circle cx="100" cy="86" r="24" fill="url(#bcCoin)" />
            <circle cx="100" cy="86" r="8" fill="#ffffff" />
            <circle cx="132" cy="54" r="7" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            <Sparkle x={42} y={40} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'video-poker':
      return {
        bg: 'linear-gradient(160deg, #38bdf8 0%, #2563eb 55%, #1e3a8a 100%)',
        glow: 'rgba(255, 255, 255, 0.5)',
        svg: (
          <g>
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${36 + i * 30}, ${42 + (i === 1 ? -8 : 4)}) rotate(${(i - 1) * 11} 32 46)`}>
                <rect width="62" height="88" rx="9" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
                <text x="14" y="22" fill={i === 1 ? '#e11d48' : '#0f172a'} fontSize="16" fontWeight="900">{['K', 'A', 'Q'][i]}</text>
                <text x="31" y="58" textAnchor="middle" fill={i === 1 ? '#e11d48' : '#0f172a'} fontSize="29">{['♠', '♥', '♠'][i]}</text>
              </g>
            ))}
            <Sparkle x={158} y={36} s={8} color="#fef08a" />
          </g>
        ),
      };

    case 'baccarat':
      return {
        bg: 'linear-gradient(160deg, #2dd4bf 0%, #059669 55%, #065f46 100%)',
        glow: 'rgba(254, 240, 138, 0.55)',
        svg: (
          <g>
            <rect x="42" y="38" width="60" height="88" rx="10" fill="url(#bcWhite)" stroke="#93c5fd" strokeWidth="3" transform="rotate(-10 72 82)" />
            <text x="72" y="95" textAnchor="middle" fill="#2563eb" fontSize="38" fontWeight="900" transform="rotate(-10 72 82)">9</text>
            <rect x="98" y="44" width="60" height="88" rx="10" fill="#ffffff" stroke="#fecdd3" strokeWidth="3" transform="rotate(10 128 88)" />
            <text x="128" y="101" textAnchor="middle" fill="#e11d48" fontSize="38" fontWeight="900" transform="rotate(10 128 88)">8</text>
            <Sparkle x={100} y={28} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'blue-samurai':
      return {
        bg: 'linear-gradient(160deg, #0ea5e9 0%, #1d4ed8 55%, #312e81 100%)',
        glow: 'rgba(125, 211, 252, 0.6)',
        svg: (
          <g>
            <path d="M52 96 C52 46, 148 46, 148 96 L140 126 L60 126 Z" fill="#0284c7" stroke="#bae6fd" strokeWidth="3" />
            <polygon points="100,20 122,58 100,48 78,58" fill="#facc15" stroke="#ffffff" strokeWidth="2" />
            <path d="M64 98 L100 80 L136 98 L126 124 L100 112 L74 124 Z" fill="#ef4444" stroke="#fde047" strokeWidth="2.5" />
            <rect x="78" y="88" width="14" height="6" rx="2" fill="#fef08a" />
            <rect x="108" y="88" width="14" height="6" rx="2" fill="#fef08a" />
            <Sparkle x={40} y={40} s={8} color="#ffffff" />
          </g>
        ),
      };

    case 'primedice':
      return {
        bg: 'linear-gradient(160deg, #22d3ee 0%, #0284c7 55%, #0369a1 100%)',
        glow: 'rgba(207, 250, 254, 0.65)',
        svg: (
          <g>
            <g transform="translate(100 86) rotate(-12)">
              <rect x="-44" y="-44" width="88" height="88" rx="20" fill="#06b6d4" stroke="#ffffff" strokeWidth="4" />
              <circle cx="-18" cy="-18" r="8" fill="#ffffff" />
              <circle cx="18" cy="-18" r="8" fill="#ffffff" />
              <circle cx="0" cy="0" r="8.5" fill="#fde047" />
              <circle cx="-18" cy="18" r="8" fill="#ffffff" />
              <circle cx="18" cy="18" r="8" fill="#ffffff" />
            </g>
            <Coin cx={148} cy={46} r={12} rot={18} />
            <Sparkle x={44} y={44} s={9} color="#fef08a" />
          </g>
        ),
      };

    case 'drill':
    default:
      return {
        bg: 'linear-gradient(160deg, #fb923c 0%, #ea580c 52%, #b91c1c 100%)',
        glow: 'rgba(254, 240, 138, 0.55)',
        svg: (
          <g>
            <rect x="70" y="26" width="60" height="32" rx="10" fill="#facc15" stroke="#ffffff" strokeWidth="3" />
            <polygon points="66,58 134,58 100,142" fill="url(#bcWhite)" stroke="#475569" strokeWidth="2.5" />
            <line x1="74" y1="78" x2="126" y2="68" stroke="#334155" strokeWidth="5.5" strokeLinecap="round" />
            <line x1="80" y1="98" x2="120" y2="88" stroke="#334155" strokeWidth="5.5" strokeLinecap="round" />
            <line x1="87" y1="118" x2="113" y2="110" stroke="#334155" strokeWidth="5.5" strokeLinecap="round" />
            <Coin cx={44} cy={112} r={11} rot={-22} />
            <Sparkle x={156} y={42} s={9} color="#fef08a" />
          </g>
        ),
      };
  }
}

export const GameCardArt: React.FC<{ game: OriginalGameMeta; className?: string }> = ({ game, className = '' }) => {
  const theme = getPosterTheme(game.slug);

  return (
    <div
      className={`relative w-full aspect-[3/4] rounded-2xl overflow-hidden select-none ring-1 ring-inset ring-white/25 shadow-[0_6px_18px_rgba(0,0,0,0.35)] ${className}`}
      style={{ background: theme.bg }}
    >
      {/* Top glossy highlight & radial glow */}
      <div
        className="absolute inset-0 opacity-75 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(circle at 50% 40%, ${theme.glow}, transparent 68%)` }}
      />
      <div
        className="absolute inset-x-0 top-0 h-1/2 pointer-events-none"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 100%)' }}
      />

      {/* Centered glossy hero artwork */}
      <svg
        viewBox="0 0 200 200"
        className="absolute inset-x-0 top-0 w-full h-[76%] transition-transform duration-300 group-hover:scale-105"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bcCoin" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="45%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id="bcWhite" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#dbeafe" />
          </linearGradient>
          <linearGradient id="bcEmerald" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="50%" stopColor="#22c55e" />
            <stop offset="100%" stopColor="#14532d" />
          </linearGradient>
          <radialGradient id="bcDarkSphere" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="55%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#09090b" />
          </radialGradient>
          <radialGradient id="bcRedSphere" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="55%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#881337" />
          </radialGradient>
          <radialGradient id="bcMintBall" cx="32%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#5eead4" />
            <stop offset="100%" stopColor="#0d9488" />
          </radialGradient>
          <linearGradient id="bcPack" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f472b6" />
            <stop offset="50%" stopColor="#9333ea" />
            <stop offset="100%" stopColor="#4338ca" />
          </linearGradient>
        </defs>
        {theme.svg}
      </svg>

      {/* Signature vibrant bottom title & ORIGINAL GAME caption */}
      <div className="absolute inset-x-0 bottom-0 pb-2.5 sm:pb-3 pt-6 px-1.5 bg-gradient-to-t from-black/28 via-black/10 to-transparent flex flex-col items-center text-center gap-0.5">
        <span
          className="font-display font-extrabold tracking-tight text-white uppercase leading-[0.98] drop-shadow-[0_2px_6px_rgba(0,0,0,0.38)]"
          style={{
            fontSize: game.name.length > 14 ? '0.82rem' : game.name.length > 10 ? '0.96rem' : '1.16rem',
          }}
        >
          {game.name}
        </span>
        <span className="text-[7px] sm:text-[8px] font-bold tracking-[0.16em] text-white/85 uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
          ORIGINAL GAME
        </span>
      </div>
    </div>
  );
};
