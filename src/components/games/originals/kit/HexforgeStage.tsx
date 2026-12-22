import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HF_CELLS, HF_CELL_COL, HF_COL_SIZES, HF_COL_START, HF_PAY_SCALE, HF_RINGS, HF_SCATTER, HF_SCATTER_PAY, HF_SYMBOLS, HF_WILD,
} from '../../../../lib/hexforgeConfig';
import { FxBurst, PaytablePanel, SLOT_FX_CSS, useCountUp } from './SlotFx';
import { gTimeout } from '../../../../lib/gameSpeed';

/* ---------------------------------------------------------------- replay types (mirror server/hexforgeEngine.ts) */
interface WayWinRec { symbol: number; len: number; ways: number; x: number; cells: number[] }
interface PhaseRec { ring: 1 | 2; shift: number; grid: number[]; wins: WayWinRec[]; x: number; mult: number }
interface SpinRec {
  free: boolean; grid: number[]; wins: WayWinRec[]; x: number; mult: number;
  phases: PhaseRec[]; scatters: number; scatterX: number; total: number;
}
export interface HexforgeReplay { scale: number; spins: SpinRec[]; triggered: number; freeSpins: number }
export interface HexforgeRound { key: number; replay: HexforgeReplay; bet: number; totalX: number }

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Timings in ms (scaled by turbo). Must stay in step with the sequence in the effect below. */
const T = { flip: 900, hilite: 950, rotIntro: 520, rotStep: 300, rotSettle: 220, banner: 1700, gap: 260, end: 500 };
const k = (turbo: boolean) => (turbo ? 0.45 : 1);

export function hexforgeDurationMs(replay: HexforgeReplay, turbo: boolean): number {
  const m = k(turbo);
  let ms = 0;
  let sawFree = false;
  for (const s of replay.spins) {
    if (s.free && !sawFree) {
      sawFree = true;
      ms += T.banner * m;
    }
    ms += T.flip * m;
    if (s.wins.length || s.scatterX > 0) ms += T.hilite * m;
    for (const p of s.phases) {
      ms += (T.rotIntro + Math.abs(p.shift) * T.rotStep + T.rotSettle + (p.wins.length ? T.hilite : 0)) * m;
    }
    ms += T.gap * m;
  }
  return Math.round(ms + T.end * m + 500);
}

/* ---------------------------------------------------------------- board geometry (flat-top hexes) */
const R = 1; // circumradius unit
const SQ3 = Math.sqrt(3);
const BOARD_W = R * (1.5 * (HF_COL_SIZES.length - 1) + 2); // 8
const BOARD_H = SQ3 * R * Math.max(...HF_COL_SIZES); // 8.66

function posOf(idx: number) {
  const c = HF_CELL_COL[idx];
  const i = idx - HF_COL_START[c];
  const x = R + 1.5 * R * c;
  const y = BOARD_H / 2 + (i - (HF_COL_SIZES[c] - 1) / 2) * SQ3 * R;
  return { left: ((x - R) / BOARD_W) * 100, top: ((y - (SQ3 * R) / 2) / BOARD_H) * 100, cx: (x / BOARD_W) * 100, cy: (y / BOARD_H) * 100 };
}
const POS = Array.from({ length: HF_CELLS }, (_, i) => posOf(i));
const TILE_W = ((2 * R) / BOARD_W) * 100;
const TILE_H = ((SQ3 * R) / BOARD_H) * 100;

/* ---------------------------------------------------------------- symbols */
const TINT: Record<number, [string, string]> = {
  0: ['#3a2a14', '#6b4a1c'],
  1: ['#10303a', '#1e6a7a'],
  2: ['#3a1018', '#7a1c2e'],
  3: ['#3a2606', '#7a5410'],
  4: ['#262b34', '#4a5463'],
  5: ['#2a2410', '#5e5218'],
  6: ['#222833', '#46515f'],
  7: ['#2b2723', '#54493e'],
  8: ['#4a1a08', '#c2561a'],
  9: ['#10282c', '#1b7d86'],
};

const gearPath = (() => {
  const pts: string[] = [];
  const teeth = 8;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    const f = (a: number, r: number) => `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`;
    pts.push(f(a0, 17), f(a0 + step * 0.12, 24), f(a0 + step * 0.38, 24), f(a0 + step * 0.5, 17));
  }
  return pts.join(' ');
})();

function HexSymbol({ code }: { code: number }) {
  const common = { viewBox: '0 0 64 64', 'aria-hidden': true as const };
  switch (code) {
    case 0: // hourglass
      return (
        <svg {...common}>
          <path d="M16 10h32M16 54h32" stroke="#ffd08a" strokeWidth="5" strokeLinecap="round" />
          <path d="M20 12c0 14 10 14 12 20-2 6-12 6-12 20h24c0-14-10-14-12-20 2-6 12-6 12-20z" fill="#f6c445" fillOpacity=".16" stroke="#ffe3b5" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M24 14c1 8 5 10 8 14 3-4 7-6 8-14z" fill="#ffb347" />
          <path d="M26 52c1-8 4-9 6-12 2 3 5 4 6 12z" fill="#ff8a2a" />
        </svg>
      );
    case 1: // energy core
      return (
        <svg {...common}>
          <circle cx="32" cy="32" r="22" fill="none" stroke="#5fe3f0" strokeWidth="2" strokeDasharray="6 5" />
          <circle cx="32" cy="32" r="15" fill="#0f5360" stroke="#9af3fb" strokeWidth="2.4" />
          <circle cx="32" cy="32" r="8" fill="#e8ffff" />
          <circle cx="29" cy="29" r="3" fill="#fff" />
        </svg>
      );
    case 2: // crimson shard
      return (
        <svg {...common}>
          <path d="M32 6l16 18-6 28-10 6-10-6-6-28z" fill="#d6283c" stroke="#ffb3bd" strokeWidth="2" strokeLinejoin="round" />
          <path d="M32 6l-6 18 6 34 10-34z" fill="#ff6b7e" fillOpacity=".55" />
          <path d="M16 24h32" stroke="#ffd2d8" strokeWidth="1.4" strokeOpacity=".7" />
        </svg>
      );
    case 3: // amber shard
      return (
        <svg {...common}>
          <path d="M32 6l18 14-4 30-14 8-14-8-4-30z" fill="#f5a623" stroke="#ffe3a8" strokeWidth="2" strokeLinejoin="round" />
          <path d="M32 6l-5 22 5 30 9-30z" fill="#ffd36b" fillOpacity=".6" />
          <path d="M14 20l13 8 5-22" fill="none" stroke="#fff3cf" strokeWidth="1.3" strokeOpacity=".7" />
        </svg>
      );
    case 4: // gear
      return (
        <svg {...common}>
          <polygon points={gearPath} fill="#9aa6b8" stroke="#e4ebf5" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="32" cy="32" r="8" fill="#232830" stroke="#e4ebf5" strokeWidth="2" />
        </svg>
      );
    case 5: // bolt
      return (
        <svg {...common}>
          <path d="M37 6L14 36h13l-4 22 25-32H34z" fill="#ffd83d" stroke="#fff2a8" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    case 6: // piston
      return (
        <svg {...common}>
          <rect x="22" y="8" width="20" height="14" rx="3" fill="#cbd5e1" stroke="#f1f5f9" strokeWidth="2" />
          <rect x="29" y="22" width="6" height="16" fill="#94a3b8" />
          <rect x="16" y="38" width="32" height="18" rx="4" fill="#64748b" stroke="#cbd5e1" strokeWidth="2" />
          <path d="M20 44h24M20 50h24" stroke="#cbd5e1" strokeWidth="1.6" strokeOpacity=".7" />
        </svg>
      );
    case 7: // rivet
      return (
        <svg {...common}>
          <polygon points="32,10 49,20 49,44 32,54 15,44 15,20" fill="#8a7d6d" stroke="#d8ccbc" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="32" cy="32" r="9" fill="#5c5247" stroke="#d8ccbc" strokeWidth="1.8" />
          <circle cx="29" cy="29" r="3" fill="#efe6d8" fillOpacity=".8" />
        </svg>
      );
    case HF_WILD: // forge wild: flaming hex
      return (
        <svg {...common}>
          <polygon points="32,5 54,18 54,46 32,59 10,46 10,18" fill="#7a2a08" stroke="#ffb066" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M32 12c4 8 12 10 12 20 0 7-5 13-12 13s-12-6-12-13c0-6 4-8 5-14 3 2 4 4 5 6 1-4 0-8 2-12z" fill="#ffb347" />
          <path d="M32 26c2 4 6 5 6 10 0 4-3 7-6 7s-6-3-6-7c0-3 2-4 3-7 1 1 2 2 3 3 0-2 0-4 0-6z" fill="#fff2c4" />
          <text x="32" y="58" textAnchor="middle" fontSize="8" fontWeight="900" fontFamily="Outfit, sans-serif" fill="#ffe3b5">WILD</text>
        </svg>
      );
    case HF_SCATTER: // turbine
      return (
        <svg {...common}>
          <circle cx="32" cy="32" r="24" fill="#0b3a40" stroke="#6ff0ff" strokeWidth="2.4" />
          {Array.from({ length: 6 }, (_, i) => (
            <path key={i} d="M32 32L26 12q6-2 12 0z" fill="#6ff0ff" fillOpacity=".85" transform={`rotate(${i * 60} 32 32)`} />
          ))}
          <circle cx="32" cy="32" r="5" fill="#e8ffff" />
        </svg>
      );
    default:
      return null;
  }
}

/* ---------------------------------------------------------------- stage */
interface Tile { id: number; code: number; pos: number; fx: '' | 'win' | 'dim'; flip: number; rot: boolean }

const CSS = `
${SLOT_FX_CSS}
.hx-wrap{position:relative;width:100%}
.hx-stage{position:relative;width:100%;perspective:1100px;perspective-origin:50% 30%}
.hx-tilt{position:relative;width:100%;aspect-ratio:${BOARD_W}/${BOARD_H};transform:rotateX(24deg) scale(.88);transform-origin:50% 62%;transform-style:preserve-3d;transition:transform .5s ease}
.hx-wrap[data-feature="1"] .hx-tilt{transform:rotateX(30deg) scale(.86)}
.hx-plate{position:absolute;inset:-3.5% -4%;border-radius:26px;background:radial-gradient(120% 90% at 50% 0%,rgba(240,138,60,.16),transparent 60%),linear-gradient(160deg,#2b2f38,#14161b 60%,#0b0c10);border:2px solid #3a3f49;box-shadow:0 0 0 2px #090a0d,0 30px 40px -14px rgba(0,0,0,.85),0 0 46px rgba(240,138,60,.22),inset 0 0 40px rgba(0,0,0,.8);transform:translateZ(-14px)}
.hx-plate:before{content:"";position:absolute;inset:0;border-radius:inherit;background-image:radial-gradient(circle,rgba(255,255,255,.07) 1px,transparent 1.5px);background-size:14px 14px;opacity:.6}
.hx-ringglow{position:absolute;inset:0;pointer-events:none}
.hx-tile{position:absolute;width:${TILE_W}%;height:${TILE_H}%;transition:left .3s cubic-bezier(.45,.05,.4,1),top .3s cubic-bezier(.45,.05,.4,1);transform-style:preserve-3d;filter:drop-shadow(0 6px 4px rgba(0,0,0,.65))}
.hx-tile[data-rot="1"]{z-index:3;transform:translateZ(14px);filter:drop-shadow(0 12px 8px rgba(0,0,0,.7)) drop-shadow(0 0 8px rgba(240,138,60,.85))}
.hx-hex{position:absolute;inset:0;clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}
.hx-side{transform:translateY(7%);background:#050608}
.hx-face{background:linear-gradient(155deg,var(--t1),var(--t0));display:flex;align-items:center;justify-content:center}
.hx-face:before{content:"";position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,.28),transparent 38%,rgba(0,0,0,.35));pointer-events:none}
.hx-rim{position:absolute;inset:0;clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%);background:linear-gradient(135deg,#aeb6c4,#4a505c 40%,#8f98a8 70%,#3a3f49);transform:translateZ(0)}
.hx-inner{position:absolute;inset:5%;clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%);display:flex;align-items:center;justify-content:center}
.hx-inner svg{width:62%;height:62%;display:block;filter:drop-shadow(0 2px 2px rgba(0,0,0,.55));animation:fx-bob 3.8s ease-in-out infinite}
.hx-tile[data-flip="1"] .hx-inner{animation:hx-flip .62s cubic-bezier(.25,1.2,.5,1) both}
.hx-tile[data-fx="win"] .hx-rim{background:linear-gradient(135deg,#fff3c4,#f08a3c 45%,#ffd08a)}
.hx-tile[data-fx="win"] .hx-inner svg{animation:hx-win .5s ease-in-out infinite}
.hx-tile[data-fx="win"]{filter:drop-shadow(0 0 12px rgba(255,170,70,.95)) drop-shadow(0 6px 4px rgba(0,0,0,.6))}
.hx-tile[data-fx="dim"]{opacity:.35}
.hx-tile[data-wild="1"] .hx-face{box-shadow:inset 0 0 18px rgba(255,150,60,.7)}
.hx-tile[data-scat="1"] .hx-face{box-shadow:inset 0 0 18px rgba(80,230,255,.6)}
.hx-chip{position:absolute;left:50%;top:-2%;transform:translateX(-50%);z-index:5;padding:3px 12px;border-radius:999px;font:800 11px Outfit,sans-serif;letter-spacing:.14em;text-transform:uppercase;background:linear-gradient(180deg,#f6a85a,#d6661e);color:#2a0d00;border:1px solid #ffe3b5;white-space:nowrap;box-shadow:0 4px 14px rgba(240,138,60,.6)}
.hx-chip.cool{background:rgba(0,0,0,.55);color:#ffd9b0;border-color:rgba(240,138,60,.6);box-shadow:none}
.hx-mult{position:absolute;right:1%;top:-2%;z-index:5;font:900 clamp(16px,4.6vw,26px) Outfit,sans-serif;color:#fff1d6;text-shadow:0 0 12px #f08a3c,0 2px 0 #5a1f00;animation:hx-pop .45s cubic-bezier(.2,1.6,.4,1) both}
.hx-pop{position:absolute;transform:translate(-50%,-50%);font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(11px,3vw,17px);color:#fff1d6;text-shadow:0 0 8px #f08a3c,0 2px 0 #3a1400;animation:hx-float 1.1s ease-out forwards;pointer-events:none;white-space:nowrap;z-index:4}
.hx-banner{position:absolute;inset:-4% -4%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:26px;background:radial-gradient(circle,rgba(30,16,8,.8),rgba(5,6,9,.92));z-index:8;animation:hx-banner .35s ease-out both;text-align:center}
.hx-banner b{font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(24px,7.5vw,46px);letter-spacing:.05em;color:#ffd08a;text-shadow:0 0 22px #f08a3c,0 3px 0 #5a1f00}
.hx-banner span{font-size:12px;color:#ffe0c0;letter-spacing:.16em;text-transform:uppercase}
.hx-bar{display:flex;align-items:center;justify-content:center;gap:12px;margin:14px auto 0;width:fit-content;min-width:160px;padding:5px 26px;border-radius:999px;background:linear-gradient(180deg,rgba(0,0,0,.6),rgba(30,16,8,.6));border:1px solid rgba(240,138,60,.45);font-family:Outfit,sans-serif}
.hx-bar small{display:block;font-size:9px;letter-spacing:.16em;color:#e0a878;text-transform:uppercase}
.hx-bar strong{font-size:22px;color:#fff1d6;font-variant-numeric:tabular-nums}
.hx-bar button{font-size:11px;font-weight:700;padding:5px 12px;border-radius:999px;border:1px solid rgba(240,138,60,.55);background:rgba(0,0,0,.4);color:#ffd9b0}
@keyframes hx-flip{0%{transform:perspective(300px) rotateY(95deg) scale(.6);opacity:0}60%{transform:perspective(300px) rotateY(-12deg) scale(1.06);opacity:1}100%{transform:none;opacity:1}}
@keyframes hx-win{0%,100%{transform:scale(1)}50%{transform:scale(1.14)}}
@keyframes hx-pop{from{transform:scale(.2) rotate(-12deg);opacity:0}to{transform:none;opacity:1}}
@keyframes hx-float{from{opacity:1;transform:translate(-50%,-50%)}to{opacity:0;transform:translate(-50%,-200%)}}
@keyframes hx-banner{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.hx-tile,.hx-inner,.hx-inner svg,.hx-tilt{animation:none!important;transition:none!important}}
`;

const SAMPLE = [4, 1, 5, 0, 2, 8, 3, 6, 7, 1, 9, 5, 2, 0, 4, 8, 3, 1, 6];
const makeTiles = (grid: number[], flip: number, fx: Tile['fx'] = ''): Tile[] => grid.map((code, i) => ({ id: i, code, pos: i, fx, flip, rot: false }));
const sleep = (ms: number) => new Promise<void>((r) => gTimeout(r, ms));
const fmt = (n: number) => (n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(2) : n.toFixed(3).replace(/0$/, ''));

export function HexforgeStage({
  round, turbo, skipped, onSkip, animating, bare = false,
}: {
  bare?: boolean;
  round: HexforgeRound | null;
  turbo: boolean;
  skipped: boolean;
  onSkip: () => void;
  animating: boolean;
}) {
  const tok = useRef({ cancelled: false });
  const [tiles, setTiles] = useState<Tile[]>(() => makeTiles(SAMPLE, 0));
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);
  const [chip, setChip] = useState<{ text: string; cool?: boolean } | null>(null);
  const [mult, setMult] = useState<{ id: number; v: number } | null>(null);
  const [pops, setPops] = useState<{ id: number; text: string; left: number; top: number }[]>([]);
  const [burst, setBurst] = useState(0);
  const [shake, setShake] = useState(false);
  const [feature, setFeature] = useState(false);
  const idRef = useRef(1);

  const showFinal = (r: HexforgeRound) => {
    const last = r.replay.spins[r.replay.spins.length - 1];
    const grid = last.phases.length ? last.phases[last.phases.length - 1].grid : last.grid;
    setTiles(makeTiles(grid, 0));
    setBanner(null);
    setChip(null);
    setMult(null);
    setPops([]);
    setFeature(r.replay.spins.length > 1);
  };

  useEffect(() => {
    if (!round) {
      tok.current.cancelled = true;
      setTiles(makeTiles(SAMPLE, 0));
      setBanner(null);
      setChip(null);
      setMult(null);
      setPops([]);
      setFeature(false);
      return;
    }
    const token = { cancelled: false };
    tok.current = token;
    if (reduced()) {
      showFinal(round);
      return;
    }
    const m = k(turbo);
    const wait = async (ms: number) => {
      await sleep(ms * m);
      return !token.cancelled;
    };
    const popAt = (cell: number, text: string) => {
      const id = idRef.current++;
      setPops((p) => [...p, { id, text, left: POS[cell].cx, top: POS[cell].cy }]);
      gTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1200);
    };
    const mark = (cells: Set<number>) =>
      setTiles((ts) => ts.map((t) => ({ ...t, flip: 0, fx: cells.has(t.pos) ? 'win' : '' })));
    const clear = () => setTiles((ts) => ts.map((t) => ({ ...t, flip: 0, fx: '' })));
    const scale = round.replay.scale;
    const bet = round.bet;

    (async () => {
      const r = round.replay;
      let sawFree = false;
      let freeNo = 0;
      for (let si = 0; si < r.spins.length; si++) {
        const s = r.spins[si];
        if (s.free && !sawFree) {
          sawFree = true;
          setFeature(true);
          setBurst((b) => b + 1);
          setBanner({ title: 'FORGE FRENZY', sub: `${r.freeSpins} free spins · multiplier grows every rotation` });
          if (!(await wait(T.banner))) return;
          setBanner(null);
        }
        if (s.free) freeNo += 1;
        setChip(s.free ? { text: `Free spin ${freeNo}/${r.freeSpins}` } : null);
        setMult(s.free ? { id: idRef.current++, v: s.mult } : null);
        setTiles(makeTiles(s.grid, idRef.current++));
        if (!(await wait(T.flip))) return;
        if (s.wins.length || s.scatterX > 0) {
          const hit = new Set<number>();
          for (const w of s.wins) w.cells.forEach((i) => hit.add(i));
          if (s.scatterX > 0) s.grid.forEach((c, i) => c === HF_SCATTER && hit.add(i));
          mark(hit);
          for (const w of s.wins) popAt(w.cells[Math.floor(w.cells.length / 2)], `+${fmt(w.x * s.mult * bet * scale)}`);
          if (s.scatterX > 0) {
            const at = s.grid.findIndex((c) => c === HF_SCATTER);
            popAt(at, `+${fmt(s.scatterX * bet * scale)}`);
            if (s.scatters >= 3) {
              setBurst((b) => b + 1);
            }
          }
          if (!(await wait(T.hilite))) return;
          clear();
        }
        let cur = s.grid;
        for (const p of s.phases) {
          setChip({ text: `Forge rotates · ${p.ring === 1 ? 'inner' : 'outer'} ring`, cool: false });
          setMult({ id: idRef.current++, v: p.mult });
          const ringCells = HF_RINGS[p.ring];
          const ringSet = new Set(ringCells);
          setTiles((ts) => ts.map((t) => ({ ...t, flip: 0, fx: '', rot: ringSet.has(t.pos) })));
          if (!(await wait(T.rotIntro))) return;
          const dir = Math.sign(p.shift);
          const n = ringCells.length;
          const at = new Map(ringCells.map((c, i) => [c, i]));
          for (let step = 0; step < Math.abs(p.shift); step++) {
            setTiles((ts) =>
              ts.map((t) => (at.has(t.pos) ? { ...t, pos: ringCells[(((at.get(t.pos) as number) + dir) % n + n) % n] } : t))
            );
            if (!(await wait(T.rotStep))) return;
          }
          if (!(await wait(T.rotSettle))) return;
          cur = p.grid;
          setTiles((ts) => ts.map((t) => ({ ...t, code: cur[t.pos], rot: false })));
          if (p.wins.length) {
            const hit = new Set<number>();
            for (const w of p.wins) w.cells.forEach((i) => hit.add(i));
            mark(hit);
            for (const w of p.wins) popAt(w.cells[Math.floor(w.cells.length / 2)], `+${fmt(w.x * p.mult * bet * scale)}`);
            if (!(await wait(T.hilite))) return;
            clear();
          }
        }
        setChip(s.free ? { text: `Free spin ${freeNo}/${r.freeSpins}` } : null);
        if (!(await wait(T.gap))) return;
      }
      setChip(null);
      setMult(null);
      if (round.totalX >= 50) {
        setShake(true);
        gTimeout(() => setShake(false), 600);
      }
      await wait(T.end);
    })();
    return () => {
      token.cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.key]);

  useEffect(() => {
    if (skipped && round) {
      tok.current.cancelled = true;
      showFinal(round);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipped]);

  const winTarget = round && !animating ? round.bet * round.totalX : 0;
  const win = useCountUp(winTarget, 900);

  const ordered = useMemo(() => tiles.slice().sort((a, b) => a.id - b.id), [tiles]);

  return (
    <div className={`hx-wrap ${bare ? 'hx-bare' : ''}`} data-feature={feature ? 1 : 0}>
      <style>{CSS}</style>
      <div className={`hx-stage ${shake ? 'fx-shake' : ''}`}>
        <div className="hx-tilt">
          <div className="hx-plate" />
          {ordered.map((t) => {
            const p = POS[t.pos];
            const [t0, t1] = TINT[t.code] ?? TINT[0];
            return (
              <div
                key={t.id}
                className="hx-tile"
                data-fx={t.fx || undefined}
                data-rot={t.rot ? 1 : undefined}
                data-flip={t.flip ? 1 : undefined}
                data-wild={t.code === HF_WILD ? 1 : undefined}
                data-scat={t.code === HF_SCATTER ? 1 : undefined}
                style={{ left: `${p.left}%`, top: `${p.top}%`, ['--t0' as string]: t0, ['--t1' as string]: t1 }}
              >
                <div className="hx-hex hx-side" />
                <div className="hx-rim" />
                <div key={t.flip} className="hx-inner hx-face" style={{ animationDelay: t.flip ? `${HF_CELL_COL[t.pos] * 110}ms` : undefined }}>
                  <HexSymbol code={t.code} />
                </div>
              </div>
            );
          })}
          {pops.map((p) => (
            <div key={p.id} className="hx-pop" style={{ left: `${p.left}%`, top: `${p.top}%` }}>
              {p.text}
            </div>
          ))}
          <FxBurst fireKey={burst} />
        </div>
        {chip && <div className={`hx-chip ${chip.cool ? 'cool' : ''}`}>{chip.text}</div>}
        {mult && mult.v > 1 && (
          <div key={mult.id} className="hx-mult">
            x{mult.v}
          </div>
        )}
        {banner && (
          <div className="hx-banner" role="status">
            <b>{banner.title}</b>
            <span>{banner.sub}</span>
          </div>
        )}
      </div>
      <div className="hx-bar">
        <div>
          <small>Win</small>
          <strong>
            {animating ? '···' : win.toFixed(2)} <span style={{ fontSize: 11 }}>USDT</span>
          </strong>
        </div>
        {animating && (
          <button type="button" onClick={onSkip}>
            Skip
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- paytable */
export function HexforgePaytable({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const f = (n: number) => +(n * HF_PAY_SCALE).toPrecision(2);
  return (
    <PaytablePanel title="Paytable · 720 ways · x bet per way" defaultOpen={defaultOpen}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {HF_SYMBOLS.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <div className="h-8 w-8 shrink-0 rounded-md" style={{ background: `linear-gradient(155deg, ${TINT[s.id][1]}, ${TINT[s.id][0]})` }}>
              <HexSymbol code={s.id} />
            </div>
            <span className="font-mono text-[11px] opacity-80">{s.pays.map(f).join(' / ')}x</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 shrink-0 rounded-md" style={{ background: `linear-gradient(155deg, ${TINT[8][1]}, ${TINT[8][0]})` }}>
            <HexSymbol code={HF_WILD} />
          </div>
          <span className="opacity-80">Forge wild (columns 2-4)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 shrink-0 rounded-md" style={{ background: `linear-gradient(155deg, ${TINT[9][1]}, ${TINT[9][0]})` }}>
            <HexSymbol code={HF_SCATTER} />
          </div>
          <span className="font-mono text-[11px] opacity-80">3/4/5 pay {HF_SCATTER_PAY.join(' / ')}x</span>
        </div>
      </div>
      <p className="mt-2 opacity-70">
        Pays 3 / 4 / 5 columns from the left, multiplied by the number of matching tiles in each column. After a spin the Forge can rotate the
        inner or outer ring to its best alignment and pays again at a growing multiplier. 3+ turbines start 8 / 12 / 16 free spins where every
        spin rotates at least once and the multiplier keeps climbing. Max win 5000x.
      </p>
    </PaytablePanel>
  );
}
