import React from 'react';

interface SymbolArtProps {
  symbolId: string;
  multiplier?: number;
  holdValue?: string;
}

const RANK_STYLES: Record<string, { text: string; fill: string; stroke: string; accent: string }> = {
  iv_10: { text: '10', fill: '#d6d3d1', stroke: '#292524', accent: '#78716c' },
  iv_j: { text: 'J', fill: '#e7e5e4', stroke: '#292524', accent: '#a8a29e' },
  iv_q: { text: 'Q', fill: '#f59e0b', stroke: '#271708', accent: '#b45309' },
  iv_k: { text: 'K', fill: '#fb923c', stroke: '#2c1106', accent: '#c2410c' },
  iv_a: { text: 'A', fill: '#f87171', stroke: '#2f0b0b', accent: '#b91c1c' },
  nc_10: { text: '10', fill: '#cbd5e1', stroke: '#150d24', accent: '#64748b' },
  nc_j: { text: 'J', fill: '#67e8f9', stroke: '#0c1f2e', accent: '#0891b2' },
  nc_q: { text: 'Q', fill: '#f0abfc', stroke: '#2a0b33', accent: '#c026d3' },
  nc_k: { text: 'K', fill: '#fde047', stroke: '#2e2404', accent: '#ca8a04' },
  nc_a: { text: 'A', fill: '#fb7185', stroke: '#330a18', accent: '#e11d48' },
  gv_10: { text: '10', fill: '#cbd5e1', stroke: '#0d1d17', accent: '#475569' },
  gv_j: { text: 'J', fill: '#e2e8f0', stroke: '#0d1d17', accent: '#64748b' },
  gv_q: { text: 'Q', fill: '#fde68a', stroke: '#291f07', accent: '#b45309' },
  gv_k: { text: 'K', fill: '#f2b824', stroke: '#261c05', accent: '#b48723' },
};

export const SlotSymbolArt: React.FC<SymbolArtProps> = ({ symbolId, multiplier, holdValue }) => {
  // Rank / Card letters (crisp inked Hacksaw bold lettering)
  if (RANK_STYLES[symbolId]) {
    const s = RANK_STYLES[symbolId];
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full select-none" aria-hidden="true">
        <defs>
          <linearGradient id={`rk_${symbolId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="35%" stopColor={s.fill} />
            <stop offset="100%" stopColor={s.accent} />
          </linearGradient>
        </defs>
        <path
          d="M22 14 H78 L86 22 V78 L78 86 H22 L14 78 V22 Z"
          fill={s.stroke}
          fillOpacity="0.55"
          stroke={s.accent}
          strokeOpacity="0.45"
          strokeWidth="2.5"
        />
        <text
          x="50"
          y="67"
          textAnchor="middle"
          fontFamily="Barlow Condensed, sans-serif"
          fontWeight="800"
          fontSize={s.text.length > 1 ? '48' : '56'}
          fill={`url(#rk_${symbolId})`}
          stroke={s.stroke}
          strokeWidth="5"
          paintOrder="stroke fill"
        >
          {s.text}
        </text>
      </svg>
    );
  }

  switch (symbolId) {
    // ─── IRON VERDICT ─────────────────────────────────────────────
    case 'iv_gavel':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <g transform="rotate(-32 50 50)">
            <rect x="44" y="42" width="12" height="42" rx="4" fill="#b45309" stroke="#1c120b" strokeWidth="4" />
            <rect x="20" y="24" width="60" height="24" rx="5" fill="#94a3b8" stroke="#0f172a" strokeWidth="4.5" />
            <rect x="18" y="22" width="12" height="28" rx="3" fill="#f2b824" stroke="#1c120b" strokeWidth="3.5" />
            <rect x="70" y="22" width="12" height="28" rx="3" fill="#f2b824" stroke="#1c120b" strokeWidth="3.5" />
          </g>
        </svg>
      );
    case 'iv_scale':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="46" y="18" width="8" height="60" rx="2" fill="#eab308" stroke="#1f1606" strokeWidth="3.5" />
          <path d="M28 82 H72 L66 72 H34 Z" fill="#ca8a04" stroke="#1f1606" strokeWidth="3.5" />
          <rect x="18" y="24" width="64" height="7" rx="3" fill="#facc15" stroke="#1f1606" strokeWidth="3.5" />
          <path d="M24 31 L14 54 H34 Z" fill="#f59e0b" fillOpacity="0.3" stroke="#facc15" strokeWidth="3" strokeLinejoin="round" />
          <path d="M76 31 L66 54 H86 Z" fill="#f59e0b" fillOpacity="0.3" stroke="#facc15" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="50" cy="24" r="6" fill="#fef08a" stroke="#1f1606" strokeWidth="3" />
        </svg>
      );
    case 'iv_crest':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="36" fill="#b91c1c" stroke="#240808" strokeWidth="5" />
          <circle cx="50" cy="50" r="26" fill="#dc2626" stroke="#fca5a5" strokeWidth="2.5" strokeDasharray="5 3" />
          <polygon points="50,27 57,43 74,43 60,54 65,71 50,60 35,71 40,54 26,43 43,43" fill="#f2b824" stroke="#240808" strokeWidth="3" />
        </svg>
      );
    case 'iv_enforcer':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M20 82 C20 62 34 54 50 54 C66 54 80 62 80 82 Z" fill="#374151" stroke="#0b0c10" strokeWidth="4.5" />
          <rect x="33" y="34" width="34" height="30" rx="8" fill="#e5e7eb" stroke="#0b0c10" strokeWidth="4.5" />
          <path d="M18 36 H82 L72 26 H28 Z" fill="#b91c1c" stroke="#0b0c10" strokeWidth="4" strokeLinejoin="round" />
          <rect x="30" y="16" width="40" height="14" rx="4" fill="#991b1b" stroke="#0b0c10" strokeWidth="4" />
          <rect x="38" y="44" width="10" height="5" rx="2" fill="#f2b824" />
          <rect x="52" y="44" width="10" height="5" rx="2" fill="#f2b824" />
          <path d="M40 56 H60" stroke="#0b0c10" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'iv_wild':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,8 63,30 88,32 70,51 75,78 50,66 25,78 30,51 12,32 37,30" fill="#f2b824" stroke="#1f1404" strokeWidth="4.5" strokeLinejoin="round" />
          <text x="50" y="57" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="26" fill="#1a1204">WILD</text>
        </svg>
      );
    case 'iv_vs':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="10" y="12" width="80" height="76" rx="12" fill="#0f172a" stroke="#38bdf8" strokeWidth="4.5" />
          <path d="M10 88 L90 12" stroke="#c8372d" strokeWidth="14" opacity="0.85" />
          <text x="50" y="61" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontStyle="italic" fontSize="42" fill="#fef08a" stroke="#090d16" strokeWidth="6" paintOrder="stroke fill">
            {multiplier ? `×${multiplier}` : 'VS'}
          </text>
        </svg>
      );
    case 'iv_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M50 10 L86 28 V68 L50 90 L14 68 V28 Z" fill="#c8372d" stroke="#240707" strokeWidth="5" />
          <path d="M50 20 L74 33 V62 L50 77 L26 62 V33 Z" fill="#180e0c" stroke="#f2b824" strokeWidth="3" />
          <text x="50" y="57" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="23" fill="#f2b824">BONUS</text>
        </svg>
      );

    // ─── ACID PULSE ─────────────────────────────────────────────
    case 'ap_atom':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <ellipse cx="50" cy="50" rx="34" ry="13" fill="none" stroke="#94a3b8" strokeWidth="4" transform="rotate(30 50 50)" />
          <ellipse cx="50" cy="50" rx="34" ry="13" fill="none" stroke="#cbd5e1" strokeWidth="4" transform="rotate(-30 50 50)" />
          <circle cx="50" cy="50" r="10" fill="#a3e635" stroke="#0c1a08" strokeWidth="3.5" />
        </svg>
      );
    case 'ap_bolt':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="56,10 22,55 46,55 40,90 78,42 54,42" fill="#d9f99d" stroke="#1a2e05" strokeWidth="4.5" strokeLinejoin="round" />
        </svg>
      );
    case 'ap_hazard':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,14 88,82 12,82" fill="#facc15" stroke="#1c1917" strokeWidth="5" strokeLinejoin="round" />
          <rect x="46" y="37" width="8" height="24" rx="3" fill="#1c1917" />
          <circle cx="50" cy="71" r="5" fill="#1c1917" />
        </svg>
      );
    case 'ap_vial':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="40" y="14" width="20" height="10" rx="2" fill="#64748b" stroke="#0b1510" strokeWidth="3.5" />
          <path d="M42 24 H58 V42 L78 76 C80 82 76 86 70 86 H30 C24 86 20 82 22 76 L42 42 Z" fill="#1e293b" stroke="#0b1510" strokeWidth="4.5" />
          <path d="M31 60 H69 L75 76 C76 79 74 81 70 81 H30 C26 81 24 79 25 76 Z" fill="#38bdf8" />
          <circle cx="44" cy="69" r="3.5" fill="#e0f2fe" />
          <circle cx="57" cy="73" r="4.5" fill="#bae6fd" />
        </svg>
      );
    case 'ap_mask':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M24 44 C24 24 76 24 76 44 V68 C76 78 64 84 50 84 C36 84 24 78 24 68 Z" fill="#facc15" stroke="#18181b" strokeWidth="4.5" />
          <circle cx="37" cy="46" r="10" fill="#0f172a" stroke="#a3e635" strokeWidth="3" />
          <circle cx="63" cy="46" r="10" fill="#0f172a" stroke="#a3e635" strokeWidth="3" />
          <circle cx="50" cy="69" r="12" fill="#3f3f46" stroke="#18181b" strokeWidth="3.5" />
          <circle cx="50" cy="69" r="5" fill="#fb7185" />
        </svg>
      );
    case 'ap_skull':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M22 46 C22 22 78 22 78 46 C78 60 70 67 66 72 V84 H34 V72 C30 67 22 60 22 46 Z" fill="#fb7185" stroke="#1f0a12" strokeWidth="4.5" />
          <circle cx="38" cy="48" r="9" fill="#18181b" />
          <circle cx="62" cy="48" r="9" fill="#18181b" />
          <polygon points="50,55 44,65 56,65" fill="#18181b" />
          <rect x="40" y="72" width="5" height="10" rx="1" fill="#18181b" />
          <rect x="48" y="72" width="5" height="10" rx="1" fill="#18181b" />
          <rect x="56" y="72" width="5" height="10" rx="1" fill="#18181b" />
        </svg>
      );
    case 'ap_droid':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="18" y="20" width="64" height="60" rx="16" fill="#a3e635" stroke="#122106" strokeWidth="5" />
          <rect x="27" y="34" width="46" height="22" rx="8" fill="#090d0a" stroke="#122106" strokeWidth="3" />
          <rect x="33" y="40" width="14" height="10" rx="3" fill="#fb7185" />
          <rect x="53" y="40" width="14" height="10" rx="3" fill="#38bdf8" />
          <path d="M33 67 H67" stroke="#122106" strokeWidth="5" strokeLinecap="round" />
          <rect x="44" y="10" width="12" height="12" rx="3" fill="#38bdf8" stroke="#122106" strokeWidth="3.5" />
        </svg>
      );
    case 'ap_catalyst':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,6 88,28 88,72 50,94 12,72 12,28" fill="#1a2e05" stroke="#a3e635" strokeWidth="5" />
          <polygon points="50,16 78,32 78,68 50,84 22,68 22,32" fill="#a3e635" fillOpacity="0.2" />
          <text x="50" y="61" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="38" fill="#d9f99d" stroke="#0c1704" strokeWidth="5" paintOrder="stroke fill">
            ×{multiplier ?? 2}
          </text>
        </svg>
      );
    case 'ap_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="38" fill="#fb7185" stroke="#290611" strokeWidth="5" />
          <circle cx="50" cy="50" r="28" fill="#180a10" stroke="#fef08a" strokeWidth="3" />
          <text x="50" y="57" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="22" fill="#a3e635">BREACH</text>
        </svg>
      );
    // Hold & Spin tokens
    case 'hs_flask':
    case 'hs_epic_flask':
    case 'hs_surge':
    case 'hs_epic_surge': {
      const isEpic = symbolId.includes('epic');
      const isSurge = symbolId.includes('surge');
      const bg = isEpic ? (isSurge ? '#f43f5e' : '#eab308') : isSurge ? '#38bdf8' : '#a3e635';
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="12" y="14" width="76" height="72" rx="14" fill={bg} stroke="#0a0f0c" strokeWidth="5" />
          <text x="50" y="60" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="34" fill="#090e0a">
            {holdValue ?? '+1'}
          </text>
        </svg>
      );
    }

    // ─── FORGE STACKS ─────────────────────────────────────────────
    case 'fs_nut':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,14 82,32 82,68 50,86 18,68 18,32" fill="#64748b" stroke="#0f172a" strokeWidth="5" />
          <circle cx="50" cy="50" r="16" fill="#0f172a" stroke="#94a3b8" strokeWidth="3" />
        </svg>
      );
    case 'fs_gear':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="28" fill="#a8a29e" stroke="#1c1917" strokeWidth="5" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <rect key={deg} x="43" y="10" width="14" height="16" rx="2" fill="#d6d3d1" stroke="#1c1917" strokeWidth="3.5" transform={`rotate(${deg} 50 50)`} />
          ))}
          <circle cx="50" cy="50" r="12" fill="#1c1917" />
        </svg>
      );
    case 'fs_rivet':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="30" fill="#d6d3d1" stroke="#292524" strokeWidth="5" />
          <line x1="28" y1="50" x2="72" y2="50" stroke="#292524" strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
    case 'fs_ingot':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="22,34 78,34 88,68 12,68" fill="#e26a2c" stroke="#240e04" strokeWidth="5" strokeLinejoin="round" />
          <polygon points="28,40 72,40 78,60 22,60" fill="#fb923c" />
        </svg>
      );
    case 'fs_anvil':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M12 36 H76 L88 46 L72 54 H58 L64 70 H76 V82 H24 V70 H36 L42 54 H28 C18 54 12 46 12 36 Z" fill="#94a3b8" stroke="#0f172a" strokeWidth="4.5" strokeLinejoin="round" />
          <rect x="20" y="39" width="52" height="5" rx="2" fill="#f1f5f9" opacity="0.6" />
        </svg>
      );
    case 'fs_furnace':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M24 24 H76 L68 82 H32 Z" fill="#334155" stroke="#0f172a" strokeWidth="4.5" />
          <ellipse cx="50" cy="24" rx="26" ry="8" fill="#f97316" stroke="#0f172a" strokeWidth="4" />
          <path d="M36 44 H64 L60 72 H40 Z" fill="#facc15" />
        </svg>
      );
    case 'fs_crown':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="34" fill="#ea580c" stroke="#1f0902" strokeWidth="5" />
          <circle cx="50" cy="50" r="22" fill="#facc15" stroke="#fef08a" strokeWidth="3" />
          <polygon points="50,30 58,48 76,50 58,56 50,74 42,56 24,50 42,48" fill="#ffffff" opacity="0.88" />
        </svg>
      );
    case 'fs_hammer':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="10" y="14" width="80" height="72" rx="14" fill="#0f172a" stroke="#38bdf8" strokeWidth="5" />
          <text x="50" y="62" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="38" fill="#38bdf8">X</text>
          <text x="50" y="80" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="14" fill="#bae6fd">FORGE</text>
        </svg>
      );
    case 'fs_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,10 88,50 50,90 12,50" fill="#ef4444" stroke="#240505" strokeWidth="5" />
          <text x="50" y="56" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="22" fill="#fef08a">BONUS</text>
        </svg>
      );

    // ─── NEON CLAW ─────────────────────────────────────────────
    case 'nc_joy':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="18" y="60" width="64" height="22" rx="6" fill="#2dd4bf" stroke="#082f2c" strokeWidth="4.5" />
          <rect x="45" y="34" width="10" height="28" rx="3" fill="#e2e8f0" stroke="#082f2c" strokeWidth="3.5" />
          <circle cx="50" cy="28" r="14" fill="#e879f9" stroke="#2b0930" strokeWidth="4.5" />
          <circle cx="45" cy="24" r="4" fill="#fae8ff" />
        </svg>
      );
    case 'nc_tape':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="12" y="24" width="76" height="52" rx="8" fill="#f472b6" stroke="#2a081a" strokeWidth="4.5" />
          <rect x="20" y="34" width="60" height="24" rx="4" fill="#18181b" />
          <circle cx="36" cy="46" r="8" fill="#fde047" />
          <circle cx="64" cy="46" r="8" fill="#fde047" />
        </svg>
      );
    case 'nc_cup':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M28 36 H72 L64 84 H36 Z" fill="#38bdf8" stroke="#082f49" strokeWidth="4.5" />
          <path d="M24 36 C24 22 76 22 76 36 Z" fill="#fdf2f8" stroke="#082f49" strokeWidth="4" />
          <line x1="56" y1="12" x2="50" y2="30" stroke="#facc15" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case 'nc_crown':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,10 61,35 88,37 67,56 74,83 50,69 26,83 33,56 12,37 39,35" fill="#facc15" stroke="#2e1d02" strokeWidth="4.5" strokeLinejoin="round" />
          <circle cx="50" cy="50" r="10" fill="#e879f9" />
        </svg>
      );
    case 'nc_wild':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="50" r="36" fill="#2dd4bf" stroke="#042f2e" strokeWidth="5" />
          <circle cx="50" cy="50" r="24" fill="#0f172a" />
          <text x="50" y="57" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="22" fill="#5eead4">WILD</text>
        </svg>
      );
    case 'nc_claw':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="10" y="10" width="80" height="80" rx="14" fill="#4a044e" stroke="#e879f9" strokeWidth="5" />
          <path d="M26 24 L36 68 M50 18 L50 76 M74 24 L64 68" stroke="#f0abfc" strokeWidth="7" strokeLinecap="round" />
          <text x="50" y="64" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="34" fill="#fef08a" stroke="#1e0524" strokeWidth="5" paintOrder="stroke fill">
            {multiplier && multiplier > 1 ? `×${multiplier}` : 'CLAW'}
          </text>
        </svg>
      );
    case 'nc_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="12" y="16" width="76" height="68" rx="16" fill="#facc15" stroke="#2e2104" strokeWidth="5" />
          <text x="50" y="58" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="26" fill="#1e0a24">SHIFT</text>
        </svg>
      );

    // ─── GOLDEN VAULT ─────────────────────────────────────────────
    case 'gv_key':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <g transform="rotate(-35 50 50)">
            <circle cx="32" cy="50" r="16" fill="none" stroke="#f59e0b" strokeWidth="9" />
            <rect x="46" y="45" width="38" height="10" rx="3" fill="#f59e0b" stroke="#291704" strokeWidth="3" />
            <rect x="66" y="55" width="8" height="12" rx="2" fill="#f59e0b" />
            <rect x="76" y="55" width="8" height="9" rx="2" fill="#f59e0b" />
          </g>
        </svg>
      );
    case 'gv_watch':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="40" y="8" width="20" height="10" rx="3" fill="#f2b824" stroke="#181204" strokeWidth="3" />
          <circle cx="50" cy="54" r="32" fill="#0f2920" stroke="#10b981" strokeWidth="5" />
          <circle cx="50" cy="54" r="24" fill="#183d30" />
          <line x1="50" y1="54" x2="50" y2="36" stroke="#f2b824" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="50" y1="54" x2="65" y2="54" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="50" cy="54" r="4" fill="#f2b824" />
        </svg>
      );
    case 'gv_bag':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <path d="M38 26 V18 H62 V26" fill="none" stroke="#f2b824" strokeWidth="5" strokeLinecap="round" />
          <rect x="16" y="28" width="68" height="54" rx="10" fill="#d97706" stroke="#241503" strokeWidth="5" />
          <rect x="16" y="46" width="68" height="8" fill="#f2b824" />
          <rect x="44" y="42" width="12" height="16" rx="3" fill="#fef08a" stroke="#241503" strokeWidth="3" />
        </svg>
      );
    case 'gv_diamond':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="28,22 72,22 90,44 50,86 10,44" fill="#38bdf8" stroke="#082f49" strokeWidth="4.5" strokeLinejoin="round" />
          <polygon points="28,22 72,22 58,44 42,44" fill="#bae6fd" />
          <polygon points="42,44 58,44 50,86" fill="#0284c7" />
        </svg>
      );
    case 'gv_flash':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,10 90,82 10,82" fill="#0f172a" stroke="#f43f5e" strokeWidth="4.5" strokeLinejoin="round" />
          <path d="M34 50 H66" stroke="#fef08a" strokeWidth="5" />
          <path d="M52 50 L82 40 M52 50 L84 54 M52 50 L78 68" stroke="#38bdf8" strokeWidth="4" />
          <text x="50" y="75" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="18" fill="#fef08a">PRISM</text>
        </svg>
      );
    case 'gv_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="14" y="14" width="72" height="72" rx="14" fill="#eab308" stroke="#241c04" strokeWidth="5" />
          <circle cx="50" cy="50" r="24" fill="#18221e" stroke="#facc15" strokeWidth="3.5" />
          <circle cx="50" cy="50" r="8" fill="#10b981" />
          {[0, 60, 120, 180, 240, 300].map((d) => (
            <line key={d} x1="50" y1="30" x2="50" y2="42" stroke="#f2b824" strokeWidth="4" strokeLinecap="round" transform={`rotate(${d} 50 50)`} />
          ))}
        </svg>
      );

    // ─── SOLAR HIVE (HEXAGONAL) ─────────────────────────────────
    case 'sh_amber':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,12 83,31 83,69 50,88 17,69 17,31" fill="#f59e0b" stroke="#241603" strokeWidth="5" />
          <polygon points="50,24 72,37 72,63 50,76 28,63 28,37" fill="#fef08a" opacity="0.45" />
          <circle cx="50" cy="50" r="10" fill="#fffbeb" />
        </svg>
      );
    case 'sh_cyan':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,12 83,31 83,69 50,88 17,69 17,31" fill="#0ea5e9" stroke="#082f49" strokeWidth="5" />
          <polygon points="50,24 72,37 72,63 50,76 28,63 28,37" fill="#38bdf8" />
          <polygon points="50,33 62,50 50,67 38,50" fill="#e0f2fe" />
        </svg>
      );
    case 'sh_emerald':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,12 83,31 83,69 50,88 17,69 17,31" fill="#10b981" stroke="#052e1e" strokeWidth="5" />
          <polygon points="50,26 70,50 50,74 30,50" fill="#6ee7b7" stroke="#065f46" strokeWidth="3" />
          <circle cx="50" cy="50" r="7" fill="#ecfdf5" />
        </svg>
      );
    case 'sh_ruby':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,10 82,34 69,82 31,82 18,34" fill="#e11d48" stroke="#2d0611" strokeWidth="5" />
          <polygon points="50,22 68,40 59,70 41,70 32,40" fill="#fb7185" />
          <polygon points="50,22 59,40 50,52 41,40" fill="#ffe4e6" opacity="0.8" />
        </svg>
      );
    case 'sh_drone':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <ellipse cx="32" cy="36" rx="18" ry="9" fill="#bae6fd" stroke="#0c4a6e" strokeWidth="3" transform="rotate(-25 32 36)" />
          <ellipse cx="68" cy="36" rx="18" ry="9" fill="#bae6fd" stroke="#0c4a6e" strokeWidth="3" transform="rotate(25 68 36)" />
          <ellipse cx="50" cy="58" rx="22" ry="26" fill="#facc15" stroke="#1f1703" strokeWidth="5" />
          <rect x="30" y="49" width="40" height="7" fill="#18181b" />
          <rect x="31" y="63" width="38" height="7" fill="#18181b" />
          <circle cx="42" cy="40" r="4.5" fill="#18181b" />
          <circle cx="58" cy="40" r="4.5" fill="#18181b" />
        </svg>
      );
    case 'sh_sun':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
            <polygon key={d} points="50,6 56,24 44,24" fill="#fb923c" transform={`rotate(${d} 50 50)`} />
          ))}
          <circle cx="50" cy="50" r="26" fill="#facc15" stroke="#2e1803" strokeWidth="5" />
          <circle cx="50" cy="50" r="15" fill="#fef08a" />
        </svg>
      );
    case 'sh_wild':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,8 88,29 88,71 50,92 12,71 12,29" fill="#fef08a" stroke="#1f1503" strokeWidth="5" />
          <polygon points="50,18 78,34 78,66 50,82 22,66 22,34" fill="#0f172a" stroke="#38bdf8" strokeWidth="3" />
          <text x="50" y="58" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="26" fill="#38bdf8">WILD</text>
        </svg>
      );
    case 'sh_scatter':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <polygon points="50,8 88,29 88,71 50,92 12,71 12,29" fill="#f2b824" stroke="#241602" strokeWidth="5" />
          <polygon points="50,24 62,48 76,34 70,68 30,68 24,34 38,48" fill="#18120a" />
          <text x="50" y="81" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14" fill="#18120a">QUEEN</text>
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <rect x="16" y="16" width="68" height="68" rx="14" fill="#334155" stroke="#0f172a" strokeWidth="4" />
        </svg>
      );
  }
};
