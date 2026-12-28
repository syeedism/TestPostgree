import { useId, type CSSProperties, type ReactNode } from 'react';

/**
 * HourDrop's own poster art for each HOURGINALS game: a bold colour per game,
 * one big glossy object, gold hourglass coins and sparkles. Pure SVG, no images,
 * so it stays tiny on phones. Drawn on a 200 x 250 canvas (4:5).
 */

export interface ThumbTheme {
  /** Top colour of the card. */
  from: string;
  /** Bottom colour of the card. */
  to: string;
  /** The game's own accent, used inside the art. */
  accent: string;
}

export const THUMB_THEMES: Record<string, ThumbTheme> = {
  crash: { from: '#A12BFF', to: '#3F0F9C', accent: '#FF6BD8' },
  mines: { from: '#FF3D7F', to: '#7A0A3A', accent: '#FFB3CF' },
  plinko: { from: '#14C9B0', to: '#0A5E70', accent: '#8CFFE9' },
  dice: { from: '#4CD964', to: '#0F7A3A', accent: '#C9FFD3' },
  limbo: { from: '#3F7CFF', to: '#1A2C9E', accent: '#9FD0FF' },
  keno: { from: '#FF9D1F', to: '#B23F00', accent: '#FFE1A8' },
  tower: { from: '#E0283F', to: '#650818', accent: '#FFB3A1' },
  chicken: { from: '#FFC93C', to: '#D07A00', accent: '#FFF2B8' },
  pump: { from: '#FF6FC3', to: '#9C1470', accent: '#FFD1EC' },
  slide: { from: '#19B8FF', to: '#0A4FA3', accent: '#B5EAFF' },
  hilo: { from: '#7A5CFF', to: '#2A1A8F', accent: '#D3C8FF' },
  coinflip: { from: '#F5B71F', to: '#7E4A00', accent: '#FFE9A6' },
  wheel: { from: '#3D5BFF', to: '#7A1FD6', accent: '#BFC9FF' },
  darts: { from: '#FF6A3D', to: '#A32308', accent: '#FFD0BF' },
  snakes: { from: '#8BD62A', to: '#2E6E07', accent: '#E6FFB3' },
  russian: { from: '#6E7487', to: '#20232D', accent: '#FF5A5A' },
  moles: { from: '#C4843F', to: '#5A3212', accent: '#FFD9A8' },
  cashhunt: { from: '#1ED38A', to: '#0B5B66', accent: '#B6FFE0' },
  packs: { from: '#D04BFF', to: '#8A1466', accent: '#FFC2F3' },
  flappy: { from: '#4FE0E6', to: '#1A7FA8', accent: '#D6FDFF' },
  marblerace: { from: '#FF7F50', to: '#6A1FB0', accent: '#FFD4C2' },
  lines: { from: '#00D1C1', to: '#3B2EA8', accent: '#B3FFF8' },
  blitz: { from: '#FFD000', to: '#E0261B', accent: '#FFF6B3' },
  slice: { from: '#2BD9A0', to: '#0E4F8C', accent: '#C2FFEA' },
  blackjack: { from: '#18A05A', to: '#062E1C', accent: '#B8F5D2' },
  roulette: { from: '#C7182F', to: '#2A0610', accent: '#FFB8C2' },
};

const FALLBACK: ThumbTheme = { from: '#F2B850', to: '#7a3f12', accent: '#FFE9A6' };
export const thumbTheme = (id: string): ThumbTheme => THUMB_THEMES[id] ?? FALLBACK;

/* ---------- shared pieces ---------- */

interface P {
  /** Prefix for gradient ids, unique per drawing. */
  p: string;
  t: ThumbTheme;
}

const u = (p: string, name: string) => `url(#${p}${name})`;

function Defs({ p, t }: P) {
  return (
    <defs>
      <linearGradient id={`${p}gold`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FFF4C2" />
        <stop offset=".35" stopColor="#F7C84A" />
        <stop offset=".72" stopColor="#D9931C" />
        <stop offset="1" stopColor="#8A5410" />
      </linearGradient>
      <linearGradient id={`${p}goldEdge`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#B87412" />
        <stop offset="1" stopColor="#6E3F08" />
      </linearGradient>
      <linearGradient id={`${p}white`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset=".6" stopColor="#E9ECF5" />
        <stop offset="1" stopColor="#AEB5C8" />
      </linearGradient>
      <linearGradient id={`${p}acc`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={t.accent} />
        <stop offset=".55" stopColor={t.from} />
        <stop offset="1" stopColor={t.to} />
      </linearGradient>
      <radialGradient id={`${p}metal`} cx=".35" cy=".3" r=".8">
        <stop offset="0" stopColor="#8A93AD" />
        <stop offset=".45" stopColor="#3A4157" />
        <stop offset="1" stopColor="#10131C" />
      </radialGradient>
      <radialGradient id={`${p}ball`} cx=".35" cy=".3" r=".75">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity=".95" />
        <stop offset=".25" stopColor="#FFFFFF" stopOpacity=".25" />
        <stop offset="1" stopColor="#000000" stopOpacity=".35" />
      </radialGradient>
      <radialGradient id={`${p}glow`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity=".7" />
        <stop offset=".45" stopColor={t.accent} stopOpacity=".28" />
        <stop offset="1" stopColor={t.accent} stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${p}shadow`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#000000" stopOpacity=".45" />
        <stop offset="1" stopColor="#000000" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${p}gloss`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity=".75" />
        <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${p}flame`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFBE0" />
        <stop offset=".35" stopColor="#FFC93C" />
        <stop offset=".8" stopColor="#FF5A1F" />
        <stop offset="1" stopColor="#FF5A1F" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

/** HourDrop's hourglass mark, centred on 0,0, about 1 unit tall. */
const HOURGLASS = 'M-.36,-.5H.36L.06,-.04V.04L.36,.5H-.36L-.06,.04V-.04Z';

function Mark({ x, y, s, fill = '#8A5410', sy = 1 }: { x: number; y: number; s: number; fill?: string; sy?: number }) {
  return <path d={HOURGLASS} fill={fill} transform={`translate(${x} ${y}) scale(${s} ${s * sy})`} />;
}

/** A gold coin with the hourglass stamped on it. tilt squashes it into an ellipse. */
function Coin({ p, x, y, r, tilt = 0.55, rot = 0 }: { p: string; x: number; y: number; r: number; tilt?: number; rot?: number }) {
  const ry = r * tilt;
  const edge = r * 0.2;
  return (
    <g transform={`rotate(${rot} ${x} ${y})`}>
      <ellipse cx={x} cy={y + edge} rx={r} ry={ry} fill={u(p, 'goldEdge')} />
      <ellipse cx={x} cy={y} rx={r} ry={ry} fill={u(p, 'gold')} />
      <ellipse cx={x} cy={y} rx={r * 0.74} ry={ry * 0.74} fill="none" stroke="#FFF0B0" strokeOpacity=".7" strokeWidth={r * 0.08} />
      <Mark x={x} y={y} s={r * 0.62} sy={tilt} />
      <ellipse cx={x - r * 0.3} cy={y - ry * 0.4} rx={r * 0.28} ry={ry * 0.18} fill="#FFFFFF" opacity=".65" />
    </g>
  );
}

function Spark({ x, y, s, o = 1 }: { x: number; y: number; s: number; o?: number }) {
  return (
    <path
      d={`M${x},${y - s}Q${x},${y} ${x + s},${y}Q${x},${y} ${x},${y + s}Q${x},${y} ${x - s},${y}Q${x},${y} ${x},${y - s}Z`}
      fill="#FFFFFF"
      opacity={o}
    />
  );
}

function Shadow({ p, x = 100, y = 158, w = 70 }: { p: string; x?: number; y?: number; w?: number }) {
  return <ellipse cx={x} cy={y} rx={w} ry={w * 0.16} fill={u(p, 'shadow')} />;
}

/** A glossy ball. */
function Ball({ p, x, y, r, c }: { p: string; x: number; y: number; r: number; c: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={c} />
      <circle cx={x} cy={y} r={r} fill={u(p, 'ball')} />
    </g>
  );
}

/** Isometric die. pips per face (top, left, right), cube centre top vertex at cx,cy-s. */
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
};

function Die({
  cx,
  cy,
  s,
  faces,
  colors,
  pip,
}: {
  cx: number;
  cy: number;
  s: number;
  faces: [number, number, number];
  colors: [string, string, string];
  pip: string;
}) {
  const k = s * 0.87;
  const mats = [
    `matrix(${k} ${-s / 2} ${k} ${s / 2} ${cx - k} ${cy - s / 2})`,
    `matrix(${k} ${s / 2} 0 ${s} ${cx - k} ${cy - s / 2})`,
    `matrix(${k} ${-s / 2} 0 ${s} ${cx} ${cy})`,
  ];
  return (
    <g>
      {mats.map((m, i) => (
        <g key={i} transform={m}>
          <rect x="0" y="0" width="1" height="1" rx=".12" fill={colors[i]} />
          {PIPS[faces[i]].map(([px, py], j) => (
            <circle key={j} cx={px} cy={py} r=".085" fill={pip} />
          ))}
        </g>
      ))}
    </g>
  );
}

const HEART = 'M0,8C-12,-2 -10,-12 -4,-12C-1,-12 0,-9 0,-8C0,-9 1,-12 4,-12C10,-12 12,-2 0,8Z';
const SPADE = 'M0,-12C-12,-2 -10,6 -4,6C-2,6 -1,5 0,4L-3,10H3L0,4C1,5 2,6 4,6C10,6 12,-2 0,-12Z';
const DIAMOND = 'M0,-12L9,0L0,12L-9,0Z';

function Card({
  p,
  x,
  y,
  rot,
  label,
  suit,
  red,
  back,
}: {
  p: string;
  x: number;
  y: number;
  rot: number;
  label?: string;
  suit?: string;
  red?: boolean;
  back?: boolean;
}) {
  const ink = red ? '#E0263B' : '#141826';
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x="-27" y="-37" width="54" height="76" rx="8" fill="#000" opacity=".25" transform="translate(3 4)" />
      <rect x="-27" y="-37" width="54" height="76" rx="8" fill={back ? u(p, 'acc') : u(p, 'white')} stroke="#FFFFFF" strokeWidth="2.5" />
      {back ? (
        <>
          <rect x="-20" y="-30" width="40" height="62" rx="5" fill="none" stroke="#FFFFFF" strokeOpacity=".55" strokeWidth="1.5" />
          <Mark x={0} y={1} s={26} fill="#FFFFFF" />
        </>
      ) : (
        <>
          <text x="-19" y="-17" fontSize="17" fontWeight="900" fill={ink} fontFamily="inherit">
            {label}
          </text>
          <path d={suit} fill={ink} transform="translate(2 8) scale(1.5)" />
        </>
      )}
    </g>
  );
}

function Chip({ x, y, r, c }: { x: number; y: number; r: number; c: string }) {
  const ry = r * 0.42;
  return (
    <g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${-i * r * 0.22})`}>
          <ellipse cx={x} cy={y + ry * 0.35} rx={r} ry={ry} fill="#000" opacity=".25" />
          <ellipse cx={x} cy={y} rx={r} ry={ry} fill={c} />
          <ellipse cx={x} cy={y} rx={r} ry={ry} fill="none" stroke="#FFFFFF" strokeWidth={r * 0.16} strokeDasharray={`${r * 0.35} ${r * 0.35}`} />
          <ellipse cx={x} cy={y} rx={r * 0.62} ry={ry * 0.62} fill="#FFFFFF" opacity=".22" />
        </g>
      ))}
    </g>
  );
}

function Gem({ x, y, s, c1, c2 }: { x: number; y: number; s: number; c1: string; c2: string }) {
  return (
    <g>
      <polygon points={`${x - s},${y - 0.3 * s} ${x - 0.5 * s},${y - 0.8 * s} ${x + 0.5 * s},${y - 0.8 * s} ${x + s},${y - 0.3 * s}`} fill={c2} />
      <polygon points={`${x - 0.5 * s},${y - 0.8 * s} ${x + 0.5 * s},${y - 0.8 * s} ${x + 0.3 * s},${y - 0.3 * s} ${x - 0.3 * s},${y - 0.3 * s}`} fill="#FFFFFF" opacity=".75" />
      <polygon points={`${x - s},${y - 0.3 * s} ${x + s},${y - 0.3 * s} ${x},${y + s}`} fill={c1} />
      <polygon points={`${x - 0.3 * s},${y - 0.3 * s} ${x + 0.3 * s},${y - 0.3 * s} ${x},${y + s}`} fill="#FFFFFF" opacity=".35" />
    </g>
  );
}

function Tag({ x, y, rot, text, fill = '#FFFFFF', ink = '#1A1206', w }: { x: number; y: number; rot: number; text: string; fill?: string; ink?: string; w?: number }) {
  const width = w ?? text.length * 8.6 + 14;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x={-width / 2} y="-11" width={width} height="22" rx="7" fill="#000" opacity=".25" transform="translate(2 3)" />
      <rect x={-width / 2} y="-11" width={width} height="22" rx="7" fill={fill} />
      <text x="0" y="5.5" textAnchor="middle" fontSize="15" fontWeight="900" fill={ink} fontFamily="inherit">
        {text}
      </text>
    </g>
  );
}

/** Pie slices for wheels: n wedges of radius r around cx,cy. */
function wedges(cx: number, cy: number, r: number, n: number, colors: string[], start = -90) {
  const out: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = ((start + (360 / n) * i) * Math.PI) / 180;
    const a1 = ((start + (360 / n) * (i + 1)) * Math.PI) / 180;
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    out.push(<path key={i} d={`M${cx},${cy}L${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)}Z`} fill={colors[i % colors.length]} />);
  }
  return out;
}

/* ---------- one object per game ---------- */

type Draw = (a: P) => ReactNode;

const ART: Record<string, Draw> = {
  crash: ({ p, t }) => (
    <>
      <path d="M18,168C70,160 104,130 128,86" fill="none" stroke={t.accent} strokeOpacity=".55" strokeWidth="16" strokeLinecap="round" />
      <path d="M18,168C70,160 104,130 128,86" fill="none" stroke="#FFFFFF" strokeOpacity=".9" strokeWidth="5" strokeLinecap="round" />
      <circle cx="140" cy="66" r="40" fill={u(p, 'glow')} />
      <g transform="translate(138 70) rotate(40)">
        <path d="M-10,26Q0,70 10,26Z" fill={u(p, 'flame')} />
        <path d="M-12,8L-26,32L-9,26Z" fill={t.to} />
        <path d="M12,8L26,32L9,26Z" fill={t.to} />
        <path d="M0,-40C18,-24 18,10 11,28H-11C-18,10 -18,-24 0,-40Z" fill={u(p, 'white')} />
        <path d="M0,-40C8,-33 12,-25 14,-16H-14C-12,-25 -8,-33 0,-40Z" fill={t.from} />
        <rect x="-14" y="12" width="28" height="6" rx="2" fill={t.from} />
        <circle cx="0" cy="-4" r="8" fill="#16203F" stroke={u(p, 'gold')} strokeWidth="3.5" />
        <circle cx="-2.5" cy="-6.5" r="2.4" fill="#FFFFFF" opacity=".85" />
      </g>
      <Coin p={p} x={46} y={74} r={17} rot={-18} />
      <Coin p={p} x={172} y={132} r={13} rot={22} />
      <Coin p={p} x={70} y={128} r={10} rot={8} />
    </>
  ),
  mines: ({ p }) => (
    <>
      <Shadow p={p} x={92} y={150} w={52} />
      <circle cx="90" cy="98" r="46" fill={u(p, 'metal')} />
      <ellipse cx="72" cy="78" rx="16" ry="10" fill="#FFFFFF" opacity=".28" transform="rotate(-30 72 78)" />
      <Mark x={90} y={102} s={34} fill="#F7C84A" />
      <rect x="110" y="46" width="22" height="16" rx="4" fill="#4A5270" transform="rotate(40 121 54)" />
      <path d="M126,46C132,34 144,34 148,26" fill="none" stroke="#E9D6A8" strokeWidth="4" strokeLinecap="round" />
      <circle cx="150" cy="24" r="16" fill="#FFD84A" opacity=".35" />
      <Spark x={150} y={24} s={13} />
      <Gem x={154} y={126} s={22} c1="#FF2E78" c2="#FF9BC2" />
      <Gem x={44} y={140} s={14} c1="#8C5BFF" c2="#CDB8FF" />
    </>
  ),
  plinko: ({ p, t }) => {
    const pegs: ReactNode[] = [];
    for (let row = 0; row < 7; row++) {
      for (let i = 0; i <= row + 1; i++) {
        const x = 100 + (i - (row + 1) / 2) * 17;
        const y = 34 + row * 16;
        pegs.push(<circle key={`${row}-${i}`} cx={x} cy={y} r="3.6" fill="#FFFFFF" />);
      }
    }
    const buckets = ['#FF4D5E', '#FF9A3C', '#FFD43C', '#7BE36B', '#FFD43C', '#FF9A3C', '#FF4D5E'];
    return (
      <>
        <polygon points="100,14 22,148 178,148" fill={t.to} opacity=".55" stroke={t.accent} strokeOpacity=".7" strokeWidth="3" strokeLinejoin="round" />
        {pegs}
        {buckets.map((c, i) => (
          <rect key={i} x={30 + i * 20.5} y="150" width="18" height="14" rx="4" fill={c} />
        ))}
        <circle cx="118" cy="70" r="20" fill={u(p, 'glow')} />
        <Ball p={p} x={118} y={70} r={10} c="#F7C84A" />
        <Tag x={160} y={52} rot={14} text="1000×" />
      </>
    );
  },
  dice: ({ p }) => (
    <>
      <Shadow p={p} y={156} w={72} />
      <Die cx={68} cy={104} s={34} faces={[5, 3, 2]} colors={['#FFFFFF', '#D9DEEA', '#B4BBCD']} pip="#1A1F2E" />
      <Die cx={128} cy={92} s={42} faces={[6, 4, 1]} colors={['#FFE27A', '#E3A21F', '#B4730C']} pip="#5A3006" />
      <Coin p={p} x={40} y={52} r={14} rot={-20} />
      <Coin p={p} x={170} y={146} r={12} rot={18} />
    </>
  ),
  limbo: ({ p, t }) => (
    <>
      <rect x="88" y="18" width="24" height="112" rx="12" fill={u(p, 'gloss')} opacity=".7" />
      <ellipse cx="100" cy="132" rx="70" ry="20" fill="none" stroke={t.accent} strokeWidth="5" opacity=".8" />
      <ellipse cx="100" cy="132" rx="48" ry="13" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <ellipse cx="100" cy="132" rx="24" ry="6.5" fill="#FFFFFF" />
      <path d="M100,16L128,54H112V112H88V54H72Z" fill={u(p, 'gold')} stroke="#FFF4C2" strokeWidth="2" strokeLinejoin="round" />
      <Tag x={150} y={66} rot={12} text="100×" />
      <Tag x={46} y={92} rot={-10} text="2.5×" fill={t.accent} />
    </>
  ),
  keno: ({ p }) => {
    const ball = (x: number, y: number, r: number, c: string, n: string) => (
      <g key={n}>
        <Ball p={p} x={x} y={y} r={r} c={c} />
        <circle cx={x} cy={y} r={r * 0.56} fill="#FFFFFF" />
        <text x={x} y={y + r * 0.2} textAnchor="middle" fontSize={r * 0.58} fontWeight="900" fill="#1A1206" fontFamily="inherit">
          {n}
        </text>
      </g>
    );
    return (
      <>
        <Shadow p={p} y={150} w={64} />
        {ball(48, 62, 18, '#3D7BFF', '3')}
        {ball(158, 58, 20, '#2EC486', '21')}
        {ball(52, 136, 15, '#C04BFF', '12')}
        {ball(154, 134, 17, '#FF3D6E', '40')}
        {ball(100, 96, 42, '#F7C84A', '8')}
      </>
    );
  },
  tower: ({ p, t }) => (
    <>
      <Shadow p={p} y={158} w={60} />
      <rect x="54" y="118" width="92" height="38" rx="4" fill="#5A2430" />
      <rect x="62" y="88" width="76" height="34" rx="4" fill="#7A3240" />
      <rect x="70" y="60" width="60" height="32" rx="4" fill="#9A4452" />
      {[
        [54, 118, 92],
        [62, 88, 76],
        [70, 60, 60],
      ].map(([x, y, w]) => (
        <rect key={y} x={x - 4} y={y - 4} width={w + 8} height="7" rx="3" fill={u(p, 'gold')} />
      ))}
      {[[82, 130], [110, 130], [92, 100], [100, 70]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="12" height="16" rx="6" fill="#FFD84A" />
          <rect x={x} y={y} width="12" height="16" rx="6" fill="#FFFFFF" opacity=".35" />
        </g>
      ))}
      <polygon points="100,14 64,58 136,58" fill={u(p, 'gold')} />
      <polygon points="100,14 100,58 136,58" fill="#000" opacity=".15" />
      <line x1="100" y1="14" x2="100" y2="2" stroke="#FFF4C2" strokeWidth="3" />
      <path d="M100,3L124,8L100,14Z" fill={t.accent} />
      <path d="M150,96C166,86 172,72 168,58C178,70 182,92 162,108Z" fill={u(p, 'flame')} />
      <Coin p={p} x={38} y={84} r={13} rot={-14} />
      <Coin p={p} x={170} y={140} r={11} rot={16} />
    </>
  ),
  chicken: ({ p }) => (
    <>
      <rect x="0" y="130" width="200" height="34" fill="#2A2A3A" opacity=".55" />
      {[16, 56, 96, 136, 176].map((x) => (
        <rect key={x} x={x} y="145" width="22" height="4" rx="2" fill="#FFFFFF" opacity=".8" />
      ))}
      <line x1="86" y1="122" x2="82" y2="140" stroke="#FF9A1F" strokeWidth="4" strokeLinecap="round" />
      <line x1="104" y1="122" x2="106" y2="140" stroke="#FF9A1F" strokeWidth="4" strokeLinecap="round" />
      <circle cx="80" cy="54" r="8" fill="#FF3B3B" />
      <circle cx="91" cy="50" r="9" fill="#FF3B3B" />
      <circle cx="102" cy="55" r="7.5" fill="#FF3B3B" />
      <ellipse cx="94" cy="92" rx="38" ry="36" fill={u(p, 'white')} />
      <ellipse cx="80" cy="100" rx="18" ry="13" fill="#E3E7F0" transform="rotate(-18 80 100)" />
      <polygon points="126,86 146,93 126,100" fill="#FF9A1F" />
      <ellipse cx="124" cy="106" rx="5" ry="8" fill="#FF3B3B" />
      <circle cx="113" cy="80" r="5" fill="#1A1F2E" />
      <circle cx="114.6" cy="78.4" r="1.6" fill="#FFFFFF" />
      <ellipse cx="158" cy="116" rx="14" ry="18" fill={u(p, 'gold')} />
      <ellipse cx="153" cy="108" rx="4" ry="6" fill="#FFFFFF" opacity=".6" />
      <Spark x={176} y={92} s={8} />
      <Coin p={p} x={40} y={70} r={13} rot={-16} />
    </>
  ),
  pump: ({ p, t }) => (
    <>
      <Shadow p={p} y={160} w={50} />
      <path d="M100,98C100,112 104,120 100,130" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity=".8" />
      <path d="M100,14C142,14 152,62 128,90C118,100 108,104 100,104C92,104 82,100 72,90C48,62 58,14 100,14Z" fill={u(p, 'acc')} />
      <ellipse cx="80" cy="42" rx="11" ry="18" fill="#FFFFFF" opacity=".55" transform="rotate(-20 80 42)" />
      <polygon points="95,103 105,103 100,110" fill={t.to} />
      <rect x="86" y="128" width="28" height="30" rx="5" fill={u(p, 'metal')} />
      <rect x="97" y="114" width="6" height="16" fill="#C9CEDB" />
      <rect x="82" y="110" width="36" height="7" rx="3.5" fill={u(p, 'gold')} />
      <circle cx="152" cy="130" r="19" fill={u(p, 'white')} stroke={u(p, 'gold')} strokeWidth="4" />
      <path d="M140,134A13,13 0 0 1 164,134" fill="none" stroke="#FF3B3B" strokeWidth="3" />
      <line x1="152" y1="132" x2="161" y2="122" stroke="#1A1F2E" strokeWidth="3" strokeLinecap="round" />
      <Coin p={p} x={38} y={116} r={13} rot={-12} />
    </>
  ),
  slide: ({ p, t }) => {
    const tiles = [
      ['0.5×', '#FFFFFF'],
      ['2×', t.accent],
      ['10×', 'gold'],
      ['3×', t.accent],
      ['1.5×', '#FFFFFF'],
    ];
    return (
      <>
        <g transform="rotate(-8 100 90)">
          <rect x="-10" y="64" width="220" height="52" rx="10" fill="#000" opacity=".22" />
          {tiles.map(([label, fill], i) => {
            const big = i === 2;
            const x = 8 + i * 38 - (big ? 6 : 0);
            const w = big ? 46 : 32;
            return (
              <g key={i}>
                <rect x={x} y={big ? 60 : 70} width={w} height={big ? 60 : 40} rx="8" fill={fill === 'gold' ? u(p, 'gold') : fill} />
                <text x={x + w / 2} y={big ? 97 : 95} textAnchor="middle" fontSize={big ? 17 : 11} fontWeight="900" fill="#1A1206" fontFamily="inherit">
                  {label}
                </text>
              </g>
            );
          })}
        </g>
        <polygon points="88,36 112,36 100,56" fill={u(p, 'gold')} stroke="#FFF4C2" strokeWidth="2" strokeLinejoin="round" />
        <polygon points="88,146 112,146 100,126" fill={u(p, 'gold')} stroke="#FFF4C2" strokeWidth="2" strokeLinejoin="round" />
        <Spark x={160} y={40} s={9} />
        <Spark x={36} y={140} s={7} o={0.8} />
      </>
    );
  },
  hilo: ({ p }) => (
    <>
      <Shadow p={p} y={154} w={62} />
      <Card p={p} x={76} y={96} rot={-14} back />
      <Card p={p} x={120} y={90} rot={10} label="K" suit={HEART} red />
      <g transform="translate(164 46)">
        <circle r="17" fill="#2EC486" stroke="#FFFFFF" strokeWidth="3" />
        <path d="M0,-9L9,3H3V9H-3V3H-9Z" fill="#FFFFFF" />
      </g>
      <g transform="translate(40 146)">
        <circle r="15" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="3" />
        <path d="M0,8L8,-3H2.6V-8H-2.6V-3H-8Z" fill="#FFFFFF" />
      </g>
    </>
  ),
  coinflip: ({ p }) => (
    <>
      <Shadow p={p} y={158} w={54} />
      <path d="M44,60A62,62 0 0 1 150,40" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity=".7" />
      <path d="M156,128A62,62 0 0 1 52,142" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity=".7" />
      <circle cx="100" cy="92" r="58" fill={u(p, 'glow')} />
      <Coin p={p} x={100} y={90} r={48} tilt={0.88} rot={-12} />
      <Coin p={p} x={164} y={68} r={12} rot={24} />
      <Coin p={p} x={36} y={120} r={10} rot={-24} />
      <Spark x={52} y={40} s={9} />
    </>
  ),
  wheel: ({ p, t }) => (
    <>
      <Shadow p={p} y={160} w={56} />
      <circle cx="100" cy="92" r="60" fill={u(p, 'gold')} />
      {wedges(100, 92, 53, 12, ['#FFFFFF', t.from, '#FFD84A', t.to, '#2EC486', t.accent])}
      <circle cx="100" cy="92" r="53" fill={u(p, 'ball')} opacity=".5" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return <circle key={i} cx={100 + 57 * Math.cos(a)} cy={92 + 57 * Math.sin(a)} r="2.3" fill="#FFFBE0" />;
      })}
      <circle cx="100" cy="92" r="15" fill={u(p, 'gold')} stroke="#FFF4C2" strokeWidth="2" />
      <Mark x={100} y={92} s={13} />
      <polygon points="88,22 112,22 100,44" fill={u(p, 'white')} stroke={t.to} strokeWidth="2" strokeLinejoin="round" />
      <Tag x={162} y={150} rot={-8} text="49.5×" />
    </>
  ),
  darts: ({ p, t }) => (
    <>
      <Shadow p={p} x={92} y={158} w={56} />
      <circle cx="92" cy="96" r="56" fill="#1B1B24" />
      <circle cx="92" cy="96" r="50" fill="#FFFFFF" />
      <circle cx="92" cy="96" r="41" fill={t.to} />
      <circle cx="92" cy="96" r="32" fill="#FFFFFF" />
      <circle cx="92" cy="96" r="23" fill={t.from} />
      <circle cx="92" cy="96" r="13" fill={u(p, 'gold')} />
      <circle cx="92" cy="96" r="5" fill="#E0263B" />
      <circle cx="92" cy="96" r="56" fill={u(p, 'ball')} opacity=".35" />
      <g transform="rotate(-38 96 92)">
        <rect x="96" y="89" width="62" height="6" rx="3" fill={u(p, 'white')} />
        <polygon points="96,92 84,89.5 84,94.5" fill="#C9CEDB" />
        <path d="M150,92L172,74L164,92L172,110Z" fill={t.accent} stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
      </g>
      <Coin p={p} x={166} y={142} r={13} rot={16} />
      <Spark x={40} y={34} s={9} />
    </>
  ),
  snakes: ({ p }) => (
    <>
      <Shadow p={p} y={160} w={66} />
      <path d="M36,146C36,104 156,126 156,86C156,52 92,62 96,34" fill="none" stroke="#2E7A10" strokeWidth="22" strokeLinecap="round" />
      <path d="M36,146C36,104 156,126 156,86C156,52 92,62 96,34" fill="none" stroke="#7BE36B" strokeWidth="16" strokeLinecap="round" />
      <path d="M36,146C36,104 156,126 156,86C156,52 92,62 96,34" fill="none" stroke="#F7C84A" strokeWidth="5" strokeDasharray="6 12" strokeLinecap="round" />
      <ellipse cx="98" cy="30" rx="17" ry="13" fill="#5ECF4E" />
      <circle cx="91" cy="26" r="4" fill="#FFFFFF" />
      <circle cx="105" cy="26" r="4" fill="#FFFFFF" />
      <circle cx="91.6" cy="26.4" r="2" fill="#1A1F2E" />
      <circle cx="105.6" cy="26.4" r="2" fill="#1A1F2E" />
      <path d="M98,42V50M98,50L94,55M98,50L102,55" stroke="#FF3B5C" strokeWidth="2.4" strokeLinecap="round" />
      <Die cx={152} cy={134} s={20} faces={[6, 2, 3]} colors={['#FFFFFF', '#D9DEEA', '#B4BBCD']} pip="#1A1F2E" />
      <Die cx={52} cy={76} s={16} faces={[4, 1, 5]} colors={['#FFE27A', '#E3A21F', '#B4730C']} pip="#5A3006" />
    </>
  ),
  russian: ({ p, t }) => {
    const holes = Array.from({ length: 6 }, (_, i) => {
      const a = ((i * 60 - 90) * Math.PI) / 180;
      return [100 + 29 * Math.cos(a), 90 + 29 * Math.sin(a)] as const;
    });
    return (
      <>
        <circle cx="100" cy="90" r="64" fill={t.accent} opacity=".22" />
        <Shadow p={p} y={156} w={56} />
        <circle cx="100" cy="90" r="52" fill={u(p, 'metal')} stroke="#C9CEDB" strokeWidth="3" />
        {holes.map(([x, y], i) =>
          i === 0 ? (
            <g key={i}>
              <circle cx={x} cy={y} r="12" fill={u(p, 'gold')} />
              <circle cx={x} cy={y} r="5.5" fill="#B87412" stroke="#FFF4C2" strokeWidth="1.5" />
            </g>
          ) : (
            <circle key={i} cx={x} cy={y} r="12" fill="#07080D" stroke="#5A6279" strokeWidth="2" />
          )
        )}
        <circle cx="100" cy="90" r="8" fill="#C9CEDB" />
        <path d="M36,60A70,70 0 0 1 70,24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity=".6" />
        <g transform="translate(160 132) rotate(18)">
          <rect x="-8" y="-6" width="16" height="26" rx="2" fill={u(p, 'gold')} />
          <path d="M-8,-6C-8,-22 8,-22 8,-6Z" fill="#C46A2E" />
        </g>
      </>
    );
  },
  moles: ({ p }) => (
    <>
      <ellipse cx="100" cy="134" rx="68" ry="22" fill="#2A160A" />
      <path d="M58,134C58,66 142,66 142,134Z" fill="#8A5A34" />
      <path d="M58,134C58,66 142,66 142,134Z" fill={u(p, 'ball')} opacity=".6" />
      <ellipse cx="100" cy="114" rx="24" ry="18" fill="#C79A6E" />
      <circle cx="87" cy="90" r="5" fill="#1A1F2E" />
      <circle cx="113" cy="90" r="5" fill="#1A1F2E" />
      <circle cx="88.6" cy="88.4" r="1.6" fill="#FFFFFF" />
      <circle cx="114.6" cy="88.4" r="1.6" fill="#FFFFFF" />
      <ellipse cx="100" cy="102" rx="8" ry="6" fill="#FF8FB0" />
      <rect x="95" y="110" width="10" height="8" rx="2" fill="#FFFFFF" />
      <path d="M32,134A68,22 0 0 0 168,134" fill="none" stroke={u(p, 'gold')} strokeWidth="7" />
      <g transform="rotate(30 156 52)">
        <rect x="152" y="40" width="8" height="58" rx="4" fill="#8A5A34" />
        <rect x="136" y="26" width="40" height="20" rx="5" fill={u(p, 'gold')} />
      </g>
      <Coin p={p} x={40} y={70} r={13} rot={-16} />
      <Spark x={72} y={40} s={8} />
    </>
  ),
  cashhunt: ({ p }) => (
    <>
      <Shadow p={p} y={156} w={56} />
      <path d="M84,52H116L108,66C150,84 152,148 100,148C48,148 50,84 92,66Z" fill="#C98A3A" />
      <path d="M84,52H116L108,66C150,84 152,148 100,148C48,148 50,84 92,66Z" fill={u(p, 'ball')} opacity=".55" />
      <rect x="86" y="62" width="28" height="8" rx="4" fill={u(p, 'gold')} />
      <Mark x={100} y={110} s={30} fill="#F7C84A" />
      <circle cx="100" cy="102" r="54" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <circle cx="100" cy="102" r="54" fill="none" stroke="#FF3B5C" strokeWidth="4" strokeDasharray="14 28" />
      {[
        [100, 40, 100, 58],
        [100, 146, 100, 164],
        [38, 102, 56, 102],
        [144, 102, 162, 102],
      ].map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      ))}
      <Tag x={162} y={62} rot={10} text="100×" />
      <Coin p={p} x={38} y={150} r={11} rot={-10} />
    </>
  ),
  packs: ({ p, t }) => (
    <>
      {Array.from({ length: 10 }, (_, i) => (
        <polygon key={i} points="100,90 94,-20 106,-20" fill="#FFFFFF" opacity=".16" transform={`rotate(${i * 36} 100 90)`} />
      ))}
      <Shadow p={p} y={160} w={50} />
      <g transform="rotate(-8 100 92)">
        <rect x="68" y="20" width="56" height="74" rx="6" fill={u(p, 'white')} transform="rotate(14 96 57)" />
        <path d="M58,30L64,24L70,30L76,24L82,30L88,24L94,30L100,24L106,30L112,24L118,30L124,24L130,30L136,24L142,30V150L136,156L130,150L124,156L118,150L112,156L106,150L100,156L94,150L88,156L82,150L76,156L70,150L64,156L58,150Z" fill={u(p, 'acc')} />
        <polygon points="58,60 142,40 142,58 58,78" fill="#FFFFFF" opacity=".22" />
        <circle cx="100" cy="100" r="26" fill={t.to} opacity=".6" />
        <Mark x={100} y={100} s={36} fill="#F7C84A" />
        <text x="100" y="146" textAnchor="middle" fontSize="12" fontWeight="900" fill="#FFFFFF" fontFamily="inherit" letterSpacing="1">
          HOURDROP
        </text>
      </g>
      <Spark x={156} y={44} s={10} />
      <Spark x={42} y={126} s={8} />
    </>
  ),
  flappy: ({ p }) => (
    <>
      <rect x="140" y="-10" width="34" height="62" rx="5" fill={u(p, 'gold')} />
      <rect x="134" y="44" width="46" height="14" rx="4" fill={u(p, 'gold')} />
      <rect x="24" y="126" width="34" height="50" rx="5" fill={u(p, 'gold')} />
      <rect x="18" y="120" width="46" height="14" rx="4" fill={u(p, 'gold')} />
      <path d="M74,84C50,58 22,62 12,72C30,72 36,82 24,90C42,88 46,98 38,106C58,102 70,96 74,84Z" fill="#FFFFFF" />
      <path d="M126,84C150,58 178,62 188,72C170,72 164,82 176,90C158,88 154,98 162,106C142,102 130,96 126,84Z" fill="#FFFFFF" />
      <path d="M74,84C56,70 38,70 30,76" fill="none" stroke="#C9E3F5" strokeWidth="2" />
      <path d="M126,84C144,70 162,70 170,76" fill="none" stroke="#C9E3F5" strokeWidth="2" />
      <Coin p={p} x={100} y={86} r={32} tilt={0.92} />
      <path d="M100,124L96,140M104,124L110,138" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <Spark x={60} y={40} s={9} />
    </>
  ),
  marblerace: ({ p, t }) => (
    <>
      <path d="M-10,60C60,40 150,70 150,104C150,136 70,130 30,160" fill="none" stroke="#000" strokeOpacity=".25" strokeWidth="40" strokeLinecap="round" />
      <path d="M-10,60C60,40 150,70 150,104C150,136 70,130 30,160" fill="none" stroke={t.accent} strokeOpacity=".5" strokeWidth="34" strokeLinecap="round" />
      <path d="M-10,60C60,40 150,70 150,104C150,136 70,130 30,160" fill="none" stroke={u(p, 'gold')} strokeWidth="3" strokeDasharray="1 0" />
      <Ball p={p} x={36} y={54} r={10} c="#3D7BFF" />
      <Ball p={p} x={90} y={56} r={12} c="#2EC486" />
      <Ball p={p} x={140} y={88} r={15} c="#FF3B5C" />
      <Ball p={p} x={112} y={128} r={19} c="#F7C84A" />
      <g transform="translate(160 30)">
        <line x1="0" y1="0" x2="0" y2="40" stroke="#FFFFFF" strokeWidth="3" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={2 + (i % 2) * 9} y={Math.floor(i / 2) * 9} width="9" height="9" fill={i === 0 || i === 3 ? '#FFFFFF' : '#1A1F2E'} />
        ))}
      </g>
      <Spark x={60} y={150} s={8} />
    </>
  ),
  lines: ({ p, t }) => (
    <>
      {[56, 100, 144].map((x) => (
        <rect key={x} x={x - 9} y="24" width="18" height="132" rx="9" fill="#000" opacity=".28" />
      ))}
      <path d="M56,120L100,60L144,92" fill="none" stroke={t.accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity=".85" />
      {[
        [56, 120],
        [100, 60],
        [144, 92],
      ].map(([x, y]) => (
        <g key={x}>
          <circle cx={x} cy={y} r="20" fill={u(p, 'glow')} />
          <circle cx={x} cy={y} r="13" fill={u(p, 'gold')} stroke="#FFF4C2" strokeWidth="2.5" />
        </g>
      ))}
      <Tag x={170} y={140} rot={-8} text="150×" />
      <Spark x={34} y={52} s={8} />
    </>
  ),
  blitz: ({ p, t }) => (
    <>
      <circle cx="100" cy="88" r="64" fill="none" stroke="#FFFFFF" strokeWidth="3" opacity=".35" />
      <circle cx="100" cy="88" r="48" fill="none" stroke="#FFFFFF" strokeWidth="3" opacity=".55" />
      <circle cx="100" cy="88" r="56" fill={u(p, 'glow')} />
      <path d="M112,14L58,100H94L82,166L144,72H106Z" fill={u(p, 'gold')} stroke="#FFFBE0" strokeWidth="4" strokeLinejoin="round" />
      <path d="M112,14L58,100H94L100,72Z" fill="#FFFFFF" opacity=".35" />
      {[
        [30, 60, 46, 66],
        [160, 116, 176, 126],
        [150, 40, 166, 30],
      ].map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={t.accent} strokeWidth="4" strokeLinecap="round" />
      ))}
    </>
  ),
  slice: ({ p, t }) => (
    <>
      <Shadow p={p} y={158} w={60} />
      <g transform="translate(-8 -6)">
        <path d="M60,96A44,44 0 0 1 140,72Z" fill={u(p, 'metal')} />
        <path d="M66,94L134,74" stroke={t.accent} strokeWidth="6" />
      </g>
      <g transform="translate(8 8)">
        <path d="M60,96A44,44 0 0 0 140,72Z" fill={u(p, 'metal')} />
        <path d="M66,94L134,74" stroke={t.accent} strokeWidth="6" />
      </g>
      <path d="M22,128C70,104 130,72 186,40" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
      <path d="M22,128C70,104 130,72 186,40" fill="none" stroke={t.accent} strokeWidth="14" strokeLinecap="round" opacity=".35" />
      <Gem x={164} y={124} s={14} c1={t.from} c2={t.accent} />
      <Spark x={46} y={46} s={9} />
      <Spark x={150} y={150} s={6} />
      <Coin p={p} x={40} y={150} r={11} rot={-14} />
    </>
  ),
  blackjack: ({ p }) => (
    <>
      <Shadow p={p} y={156} w={66} />
      <Card p={p} x={80} y={90} rot={-12} label="A" suit={SPADE} />
      <Card p={p} x={122} y={88} rot={12} label="K" suit={DIAMOND} red />
      <Chip x={44} y={146} r={20} c="#E0263B" />
      <Chip x={162} y={146} r={17} c="#1A1F2E" />
      <Spark x={160} y={38} s={9} />
    </>
  ),
  roulette: ({ p }) => {
    const colors: string[] = [];
    for (let i = 0; i < 18; i++) colors.push(i === 0 ? '#1BA35A' : i % 2 ? '#D41E36' : '#151821');
    return (
      <>
        <Shadow p={p} y={150} w={74} />
        <g transform="translate(0 34) scale(1 .64)">
          <circle cx="100" cy="100" r="76" fill={u(p, 'gold')} />
          <circle cx="100" cy="100" r="68" fill="#4A1C10" />
          {wedges(100, 100, 60, 18, colors)}
          <circle cx="100" cy="100" r="38" fill="#6B2C16" />
          <circle cx="100" cy="100" r="22" fill={u(p, 'gold')} />
          <circle cx="146" cy="70" r="6" fill="#FFFFFF" />
        </g>
        <rect x="96" y="66" width="8" height="34" rx="3" fill={u(p, 'gold')} />
        <rect x="80" y="70" width="40" height="6" rx="3" fill={u(p, 'gold')} />
        <circle cx="100" cy="64" r="6" fill="#FFF4C2" />
        <Spark x={44} y={40} s={9} />
        <Spark x={164} y={44} s={7} />
      </>
    );
  },
};

/** Just the drawing, filling its box. Used on the game cards and, faded, on the sidebar tiles. */
export function OriginalArtSvg({
  id,
  className,
  style,
  crop,
}: {
  id: string;
  className?: string;
  style?: CSSProperties;
  /** Only the drawing's area (no room left for the title), for wide boxes like sidebar tiles. */
  crop?: boolean;
}) {
  const raw = useId();
  const p = `ot${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  const t = thumbTheme(id);
  const draw = ART[id];
  return (
    <svg viewBox={crop ? '0 8 200 164' : '0 0 200 250'} className={className} style={style} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
      <Defs p={p} t={t} />
      <circle cx="100" cy="88" r="92" fill={u(p, 'glow')} opacity=".8" />
      <g fontFamily="'Bricolage Grotesque', 'Figtree', system-ui, sans-serif">{draw ? draw({ p, t }) : <Coin p={p} x={100} y={90} r={44} tilt={0.9} />}</g>
    </svg>
  );
}

/** Title size so the longest word fills about four fifths of the card. */
function titleSize(name: string) {
  const words = name.split(' ');
  const longest = Math.max(...words.map((w) => w.length));
  return Math.min(words.length > 1 ? 15.5 : 20, 86 / (longest * 0.64));
}

/**
 * The full poster thumbnail: colour, art, heavy title and the "HourDrop Original" line.
 * Text is HTML on top of the art so it stays crisp and readable.
 */
export function OriginalThumb({
  id,
  name,
  players,
  badge,
  soon,
}: {
  id: string;
  name: string;
  /** Players in this game in the last few minutes. Hidden when 0 or unknown. */
  players?: number;
  /** Replaces the player chip, e.g. PAUSED or SOON. */
  badge?: string;
  soon?: boolean;
}) {
  const t = thumbTheme(id);
  const style = {
    background: `radial-gradient(120% 70% at 50% 30%, color-mix(in srgb, ${t.from} 80%, #ffffff) 0%, ${t.from} 42%, ${t.to} 100%)`,
  } as CSSProperties;
  const words = name.toUpperCase().split(' ');
  return (
    <div className={`ot-thumb ${soon ? 'ot-soon' : ''}`} style={style}>
      <OriginalArtSvg id={id} className="ot-art" />
      <div className="ot-text">
        <div className="ot-title" style={{ fontSize: `${titleSize(name)}cqw` }}>
          {words.map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>
        <div className="ot-sub">HourDrop Original</div>
      </div>
      {badge ? (
        <span className="ot-chip ot-chip-badge">{badge}</span>
      ) : players && players > 0 ? (
        <span className="ot-chip" aria-label={`${players} playing`}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="5" r="3.2" fill="currentColor" />
            <path d="M2,15C2,10.5 4.8,9 8,9C11.2,9 14,10.5 14,15Z" fill="currentColor" />
          </svg>
          {players > 999 ? `${(players / 1000).toFixed(1)}k` : players}
        </span>
      ) : null}
    </div>
  );
}
