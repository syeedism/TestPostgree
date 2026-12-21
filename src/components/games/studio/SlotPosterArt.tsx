import React from 'react';
import { GameId } from '../../../games/studio/types';

export const SlotPosterArt: React.FC<{ slotId: GameId }> = ({ slotId }) => {
  switch (slotId) {
    case 'iron-megaways':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_iv" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2e150b" />
              <stop offset="55%" stopColor="#120d0b" />
              <stop offset="100%" stopColor="#3c2408" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_iv)" />
          {/* Top horizontal tracker */}
          <rect x="92" y="18" width="176" height="26" rx="6" fill="#2b190d" stroke="#f2b824" strokeWidth="2.5" />
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={100 + i * 42} y="23" width="34" height="16" rx="3" fill="#f2b824" opacity={i === 1 ? 0.95 : 0.45} />
          ))}
          {/* 6 variable-height Megaways columns */}
          {[4, 6, 3, 7, 5, 2].map((h, c) => {
            const x = 44 + c * 46;
            const ch = 18;
            return Array.from({ length: h }, (_, r) => (
              <rect
                key={`${c}_${r}`}
                x={x}
                y={52 + r * (ch + 3)}
                width="38"
                height={ch}
                rx="4"
                fill={(c + r) % 4 === 0 ? '#f2b824' : '#1f1713'}
                fillOpacity={(c + r) % 4 === 0 ? 0.85 : 0.9}
                stroke={(c + r) % 4 === 0 ? '#fef08a' : '#784c24'}
                strokeWidth="1.5"
              />
            ));
          })}
          <text x="180" y="128" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontStyle="italic" fontSize="36" fill="#fef08a" stroke="#110905" strokeWidth="6" paintOrder="stroke fill">
            117,649 WAYS
          </text>
        </svg>
      );
    case 'solar-hive':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_sh" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#092638" />
              <stop offset="50%" stopColor="#070f16" />
              <stop offset="100%" stopColor="#1b260c" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_sh)" />
          <circle cx="180" cy="110" r="88" fill="none" stroke="#38bdf8" strokeWidth="2" strokeDasharray="8 6" opacity="0.5" />
          {/* 3-4-5-4-3 Hex Honeycomb */}
          {[3, 4, 5, 4, 3].map((count, col) => {
            const cxBase = 104 + col * 38;
            const totalH = count * 36;
            const startY = 110 - totalH / 2 + 18;
            return Array.from({ length: count }, (_, r) => {
              const cy = startY + r * 36;
              const isHot = (col === 2 && r === 2) || (col === 1 && r === 1) || (col === 3 && r === 2);
              const pts = [0, 60, 120, 180, 240, 300]
                .map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  return `${(cxBase + Math.cos(rad) * 19).toFixed(1)},${(cy + Math.sin(rad) * 19).toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={`${col}_${r}`}
                  points={pts}
                  fill={col === 2 && r === 2 ? '#f2b824' : isHot ? '#38bdf8' : '#112533'}
                  stroke={isHot ? '#fef08a' : '#0ea5e9'}
                  strokeWidth={isHot ? 2.8 : 1.6}
                />
              );
            });
          })}
        </svg>
      );
    case 'vault-breaker':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_vb" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#09291d" />
              <stop offset="55%" stopColor="#07110d" />
              <stop offset="100%" stopColor="#261d05" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_vb)" />
          {/* 4 Jackpot Marquee Bars */}
          {[
            { label: 'MINI', color: '#38bdf8' },
            { label: 'MINOR', color: '#a3e635' },
            { label: 'MAJOR', color: '#e879f9' },
            { label: 'GRAND', color: '#f2b824' },
          ].map((jp, i) => (
            <g key={jp.label}>
              <rect x={38 + i * 73} y={20} width="65" height="28" rx="6" fill="#0d1d16" stroke={jp.color} strokeWidth="2.5" />
              <text x={70 + i * 73} y="39" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14" fill={jp.color}>
                {jp.label}
              </text>
            </g>
          ))}
          {/* 5x3 Cash Orb Vault */}
          {[0, 1, 2].map((r) =>
            [0, 1, 2, 3, 4].map((c) => {
              const cx = 68 + c * 56;
              const cy = 84 + r * 48;
              const locked = (r + c) % 2 === 0;
              return locked ? (
                <g key={`${r}_${c}`}>
                  <circle cx={cx} cy={cy} r="20" fill={r === 1 && c === 2 ? '#e879f9' : '#f2b824'} stroke="#1a1204" strokeWidth="3" />
                  <text x={cx} y={cy + 5} textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="13" fill="#140d03">
                    {r === 1 && c === 2 ? 'MAJ' : '$50'}
                  </text>
                </g>
              ) : (
                <rect key={`${r}_${c}`} x={cx - 21} y={cy - 18} width="42" height="36" rx="6" fill="#0e1e18" stroke="#1d3b30" strokeWidth="1.5" />
              );
            })
          )}
        </svg>
      );
    case 'forge-reactor':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_fr" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#3c1306" />
              <stop offset="60%" stopColor="#130c09" />
              <stop offset="100%" stopColor="#1f2810" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_fr)" />
          {/* 7x7 dense cluster tiles */}
          {[0, 1, 2, 3, 4, 5, 6].map((r) =>
            [0, 1, 2, 3, 4, 5, 6].map((c) => {
              const hot = c >= 2 && c <= 4 && r >= 2 && r <= 4;
              return (
                <rect
                  key={`${r}_${c}`}
                  x={42 + c * 31}
                  y={16 + r * 27}
                  width="26"
                  height="22"
                  rx="4"
                  fill={hot ? '#fb923c' : '#21140e'}
                  stroke={hot ? '#fef08a' : '#572812'}
                  strokeWidth={hot ? 2 : 1}
                />
              );
            })
          )}
          {/* Side Vertical Reactor Charge Tube */}
          <rect x="282" y="20" width="38" height="180" rx="14" fill="#0e1210" stroke="#a3e635" strokeWidth="3" />
          <rect x="288" y="64" width="26" height="130" rx="10" fill="#a3e635" opacity="0.9" />
          <text x="301" y="52" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14" fill="#d9f99d">MAX</text>
        </svg>
      );
    case 'neon-drum':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_nd" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2c0838" />
              <stop offset="55%" stopColor="#0e0817" />
              <stop offset="100%" stopColor="#082927" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_nd)" />
          {/* 3x3 bold arcade reels */}
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <rect
                key={`${r}_${c}`}
                x={36 + c * 66}
                y={24 + r * 58}
                width="58"
                height="50"
                rx="9"
                fill={r === 1 ? '#3b0764' : '#190e26'}
                stroke={r === 1 ? '#e879f9' : '#6b21a8'}
                strokeWidth={r === 1 ? 3 : 1.5}
              />
            ))
          )}
          {/* Tall 4th Multiplier Drum */}
          <rect x="252" y="20" width="76" height="180" rx="14" fill="#0d2120" stroke="#2dd4bf" strokeWidth="4" />
          <text x="290" y="64" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="20" fill="#64748b">×10</text>
          <rect x="258" y="84" width="64" height="52" rx="10" fill="#e879f9" />
          <text x="290" y="121" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="34" fill="#18051c">×100</text>
          <text x="290" y="168" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="20" fill="#64748b">×25</text>
        </svg>
      );

    case 'golden-keno':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_gk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#091521" />
              <stop offset="55%" stopColor="#0d1118" />
              <stop offset="100%" stopColor="#2a1d06" />
            </linearGradient>
            <radialGradient id="pm_gk_orb" cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="48%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </radialGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_gk)" />
          {/* 8x5 Keno tile silhouette */}
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
              const hitSet = new Set(['1,1', '2,3', '5,0', '6,2', '4,4']);
              const pickSet = new Set(['0,2', '3,1', '7,3']);
              const key = `${c},${r}`;
              const isHit = hitSet.has(key);
              const isPick = pickSet.has(key);
              return (
                <rect
                  key={key}
                  x={28 + c * 39}
                  y={22 + r * 36}
                  width="32"
                  height="28"
                  rx="6"
                  fill={isHit ? '#38bdf8' : isPick ? '#f2b824' : '#171c26'}
                  fillOpacity={isHit ? 0.85 : isPick ? 0.35 : 0.9}
                  stroke={isHit ? '#e0f2fe' : isPick ? '#f2b824' : '#263042'}
                  strokeWidth={isHit || isPick ? 2 : 1}
                />
              );
            })
          )}
          {/* Transformer Golden Ball Core */}
          <circle cx="180" cy="110" r="64" fill="none" stroke="#38bdf8" strokeWidth="3" strokeDasharray="16 10" opacity="0.7" />
          <polygon points="180,58 225,84 225,136 180,162 135,136 135,84" fill="#120f08" fillOpacity="0.88" stroke="#f2b824" strokeWidth="3" />
          <path d="M126 110 L146 82 L146 138 Z" fill="#b91c1c" opacity="0.92" />
          <path d="M234 110 L214 82 L214 138 Z" fill="#c2410c" opacity="0.92" />
          <circle cx="180" cy="110" r="34" fill="url(#pm_gk_orb)" stroke="#fef08a" strokeWidth="3.5" />
          <text x="180" y="122" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="34" fill="#140e06">
            70
          </text>
        </svg>
      );

    case 'snakes-ladders':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_sl" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#082414" />
              <stop offset="55%" stopColor="#0c1216" />
              <stop offset="100%" stopColor="#2a1114" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_sl)" />
          {/* Board silhouette */}
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4, 5, 6].map((c) => (
              <rect
                key={`${r}_${c}`}
                x={58 + c * 35}
                y={18 + r * 35}
                width="32"
                height="32"
                rx="4"
                fill={(r + c) % 2 === 0 ? '#141e26' : '#0f161d'}
                stroke="#22c55e"
                strokeOpacity="0.16"
              />
            ))
          )}
          {/* Glowing Golden Ladder */}
          <g stroke="#f2b824" strokeWidth="5" strokeLinecap="round">
            <line x1="100" y1="176" x2="148" y2="42" />
            <line x1="126" y1="184" x2="174" y2="50" stroke="#fef08a" />
          </g>
          {[0, 1, 2, 3, 4].map((i) => {
            const t = (i + 1) / 6;
            const lx = 100 + 48 * t;
            const ly = 176 - 134 * t;
            return <line key={i} x1={lx} y1={ly} x2={lx + 26} y2={ly + 8} stroke="#fef08a" strokeWidth="3.5" strokeLinecap="round" />;
          })}
          {/* Neon Viper Snake */}
          <path d="M250 40 C295 75, 200 105, 255 140 C285 160, 235 178, 222 186" fill="none" stroke="#f43f5e" strokeWidth="14" strokeLinecap="round" opacity="0.28" />
          <path d="M250 40 C295 75, 200 105, 255 140 C285 160, 235 178, 222 186" fill="none" stroke="#f43f5e" strokeWidth="7" strokeLinecap="round" />
          <path d="M250 40 C295 75, 200 105, 255 140 C285 160, 235 178, 222 186" fill="none" stroke="#fef08a" strokeWidth="2" strokeDasharray="6 8" strokeLinecap="round" />
          <circle cx="250" cy="40" r="10" fill="#f43f5e" stroke="#fef08a" strokeWidth="2" />
          {/* 3D Die Badge */}
          <rect x="274" y="138" width="52" height="52" rx="11" fill="#fffaf0" stroke="#f2b824" strokeWidth="3" />
          <circle cx="289" cy="153" r="4.5" fill="#14161c" />
          <circle cx="311" cy="153" r="4.5" fill="#14161c" />
          <circle cx="300" cy="164" r="4.5" fill="#c8372d" />
          <circle cx="289" cy="175" r="4.5" fill="#14161c" />
          <circle cx="311" cy="175" r="4.5" fill="#14161c" />
        </svg>
      );

    case 'ludo-arena':
      return (
        <svg viewBox="0 0 360 220" className="w-full h-full object-cover" aria-hidden="true">
          <defs>
            <linearGradient id="pm_la" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#091829" />
              <stop offset="50%" stopColor="#0c1018" />
              <stop offset="100%" stopColor="#1e1424" />
            </linearGradient>
          </defs>
          <rect width="360" height="220" fill="url(#pm_la)" />
          {/* 4-color classic Ludo mini board */}
          <rect x="92" y="22" width="176" height="176" rx="14" fill="#10151f" stroke="#f2b824" strokeWidth="3" />
          <rect x="102" y="32" width="60" height="60" rx="8" fill="#14532d" stroke="#22c55e" strokeWidth="2.5" />
          <rect x="198" y="32" width="60" height="60" rx="8" fill="#713f12" stroke="#facc15" strokeWidth="2.5" />
          <rect x="102" y="128" width="60" height="60" rx="8" fill="#7f1d1d" stroke="#ef4444" strokeWidth="2.5" />
          <rect x="198" y="128" width="60" height="60" rx="8" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2.5" />
          {/* Center triangles */}
          <polygon points="162,92 198,92 180,110" fill="#facc15" />
          <polygon points="198,92 198,128 180,110" fill="#38bdf8" />
          <polygon points="162,128 198,128 180,110" fill="#ef4444" />
          <polygon points="162,92 162,128 180,110" fill="#22c55e" />
          {/* Glowing pawns */}
          <circle cx="132" cy="62" r="10" fill="#4ade80" stroke="#fff" strokeWidth="2" />
          <circle cx="228" cy="62" r="10" fill="#fde047" stroke="#fff" strokeWidth="2" />
          <circle cx="132" cy="158" r="10" fill="#f87171" stroke="#fff" strokeWidth="2" />
          <circle cx="228" cy="158" r="10" fill="#7dd3fc" stroke="#fff" strokeWidth="2" />
          {/* Live Room Tag */}
          <circle cx="180" cy="110" r="10" fill="#0b0e14" stroke="#fef08a" strokeWidth="2" />
          <text x="180" y="114" textAnchor="middle" fontSize="9" fill="#fef08a" fontWeight="bold">★</text>
        </svg>
      );
  }
};
