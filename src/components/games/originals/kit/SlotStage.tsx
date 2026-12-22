import { useEffect, useMemo, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { COLS, MAX_WIN_X, ORB_BASE, ROWS, SCATTER, SYMBOLS } from '../../../../lib/slotConfig';
import { SlotDefs, SlotSymbolIcon } from './SlotSymbols';
import { FxBurst, PaytablePanel, SLOT_FX_CSS, useCountUp } from './SlotFx';
import { gTimeout, gRaf } from '../../../../lib/gameSpeed';

export interface SlotReplayStep {
  grid: number[];
  wins: { sym: number; count: number; pay: number }[];
  removed: number[];
  stepWin: number;
}

export interface SlotReplaySpin {
  free: boolean;
  steps: SlotReplayStep[];
  orbs: number[];
  multiplier: number;
  baseWin: number;
  win: number;
  scatters: number;
  awarded: number;
  freeMultiplier: number;
}

export interface SlotReplay {
  scale: number;
  spins: SlotReplaySpin[];
}

export interface SlotRound {
  key: number;
  replay: SlotReplay;
  /** Stake of this round in USDT. */
  bet: number;
  /** Final payout as a multiple of the stake. */
  totalX: number;
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const BASE_TIMING = { drop: 700, hilite: 700, pop: 280, fall: 560, orbs: 1200, bank: 500, banner: 2000, gap: 350 };

function timing(turbo: boolean) {
  const k = turbo ? 0.4 : 1;
  return {
    drop: BASE_TIMING.drop * k,
    hilite: BASE_TIMING.hilite * k,
    pop: BASE_TIMING.pop * k,
    fall: BASE_TIMING.fall * k,
    orbs: BASE_TIMING.orbs * k,
    bank: BASE_TIMING.bank * k,
    banner: BASE_TIMING.banner * k,
    gap: BASE_TIMING.gap * k,
  };
}

/** Total playback time of a round; the play screen settles the wallet when this has elapsed. */
export function slotDurationMs(replay: SlotReplay, turbo: boolean): number {
  if (reduced()) return 0;
  const d = timing(turbo);
  let ms = 400;
  for (const s of replay.spins) {
    ms += d.drop;
    for (const st of s.steps) if (st.wins.length) ms += d.hilite + d.pop + d.fall;
    if (s.baseWin > 0 && s.multiplier > 1) ms += d.orbs;
    if (s.win > 0) ms += d.bank;
    if (s.awarded > 0) ms += d.banner;
    ms += d.gap;
  }
  return Math.round(ms + 300);
}

interface Cell {
  id: number;
  sym: number;
  col: number;
  row: number;
  fx: '' | 'win' | 'pop';
  delay: number;
}

interface Pop {
  id: number;
  text: string;
  left: number;
  top: number;
}

const SAMPLE_GRID = [
  7, 3, 5, 2, 6, 4, 1, 6, 8, 4, 7, 5, 5, 7, 2, 3, 0, 6, 4, 2, 6, 5, 7, 1, 3, 7, 4, 5, 6, 2,
];

const CSS = `
${SLOT_FX_CSS}
.sl-bare.sl-wrap,.sl-bare.sl-wrap.sl-free{background:none;border:0;box-shadow:none;padding:0;overflow:visible}
.sl-bare.fx-breathe{animation:none}
.sl-bare .sl-title,.sl-bare .sl-skip,.sl-bare .sl-bar>div:last-child{display:none}
.sl-bare .sl-top{justify-content:center;min-height:0;margin-bottom:6px}
.sl-bare .sl-board{border:clamp(6px,1.6vw,11px) solid transparent;border-radius:20px;background:radial-gradient(120% 100% at 50% 0%,rgba(255,214,102,.12),transparent 60%) padding-box,linear-gradient(#1a0710,#0d0407) padding-box,linear-gradient(135deg,#fff1b8,#c98a14 28%,#6b3f08 52%,#f6d77a 78%,#a8680c) border-box;box-shadow:0 0 0 2px #3a0c16,0 0 44px rgba(246,196,69,.28),0 24px 60px -18px rgba(0,0,0,.8),inset 0 0 36px rgba(0,0,0,.75)}
.sl-bare .sl-bar{justify-content:center;background:linear-gradient(180deg,rgba(0,0,0,.55),rgba(40,8,16,.55));border-radius:999px;padding:5px 26px;width:fit-content;margin:10px auto 0}
.sl-bare .sl-bar strong{font-size:22px}
.sl-cell:not([data-fx]) svg{animation:fx-bob 3.6s ease-in-out infinite}
.sl-cell:nth-child(3n) svg{animation-delay:-.9s!important}.sl-cell:nth-child(3n+1) svg{animation-delay:-1.8s!important}
.sl-wrap{position:relative;border-radius:22px;padding:10px;background:linear-gradient(160deg,#4a1322,#1d0910 60%,#120609);border:1px solid rgba(241,191,74,.45);box-shadow:0 18px 50px -18px rgba(214,40,60,.45),inset 0 0 0 1px rgba(255,236,170,.08);overflow:hidden}
.sl-wrap.sl-free{background:linear-gradient(160deg,#5a3a08,#241404 60%,#120a02);border-color:rgba(255,214,102,.8);box-shadow:0 18px 60px -12px rgba(245,166,35,.6)}
.sl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-family:Outfit,DM Sans,sans-serif}
.sl-title{font-weight:800;letter-spacing:.18em;font-size:11px;color:#f6d77a;text-transform:uppercase}
.sl-chip{font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;background:rgba(0,0,0,.35);border:1px solid rgba(241,191,74,.5);color:#ffe9a8;font-variant-numeric:tabular-nums}
.sl-chip.hot{background:linear-gradient(180deg,#f6c445,#d98a14);color:#4a0a18;border-color:#fff1b8}
.sl-board{position:relative;width:100%;aspect-ratio:${COLS}/${ROWS};border-radius:14px;background:radial-gradient(120% 100% at 50% 0%,rgba(255,214,102,.1),transparent 60%),rgba(8,2,4,.55);box-shadow:inset 0 0 24px rgba(0,0,0,.6);overflow:hidden}
.sl-board:before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(241,191,74,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(241,191,74,.07) 1px,transparent 1px);background-size:calc(100%/${COLS}) calc(100%/${ROWS});pointer-events:none}
.sl-cell{position:absolute;top:0;box-sizing:border-box;padding:3.2%;transition-property:transform;transition-timing-function:cubic-bezier(.28,1.3,.52,1);will-change:transform}
.sl-cell svg{width:100%;height:100%;display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55))}
.sl-cell[data-fx="win"] svg{animation:sl-win .55s ease-in-out infinite;filter:drop-shadow(0 0 9px #ffd45a) drop-shadow(0 0 3px #fff)}
.sl-cell[data-fx="pop"]{animation:sl-pop .28s ease-in forwards}
.sl-pop{position:absolute;transform:translate(-50%,-50%);font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(13px,3.4vw,20px);color:#fff4c4;text-shadow:0 0 8px #d6283c,0 2px 0 #4a0a18,0 0 14px #f6c445;animation:sl-float 1.1s ease-out forwards;pointer-events:none;white-space:nowrap;z-index:4}
.sl-banner{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:radial-gradient(circle,rgba(40,8,16,.72),rgba(8,2,4,.86));z-index:5;animation:sl-banner .35s ease-out both;text-align:center}
.sl-banner b{font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(26px,8vw,46px);letter-spacing:.04em;color:#ffe08a;text-shadow:0 0 20px #d6283c,0 3px 0 #6b3f08}
.sl-banner span{font-size:12px;color:#ffd9de;letter-spacing:.16em;text-transform:uppercase}
.sl-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:7px 12px;border-radius:12px;background:rgba(0,0,0,.4);border:1px solid rgba(241,191,74,.3);font-family:Outfit,sans-serif}
.sl-bar small{display:block;font-size:9px;letter-spacing:.2em;color:#d9b66a;text-transform:uppercase}
.sl-bar strong{font-size:18px;font-weight:900;color:#ffe9a8;font-variant-numeric:tabular-nums}
.sl-skip{font-size:11px;font-weight:700;padding:5px 12px;border-radius:999px;background:rgba(246,196,69,.15);border:1px solid rgba(246,196,69,.5);color:#ffe9a8;cursor:pointer}
.sl-skip:hover{background:rgba(246,196,69,.3)}
@keyframes sl-win{50%{transform:scale(1.12)}}
@keyframes sl-pop{to{transform:var(--t) scale(.1);opacity:0}}
@keyframes sl-float{from{opacity:0;margin-top:8px}15%{opacity:1}to{opacity:0;margin-top:-34px}}
@keyframes sl-banner{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.sl-cell{transition:none!important}.sl-cell[data-fx="win"] svg,.sl-pop,.sl-banner{animation:none!important}}
`;

function fmtX(n: number) {
  return `${n >= 100 ? n.toFixed(0) : n.toFixed(2)}x`;
}

function bigLabel(x: number): string | null {
  if (x >= 100) return 'EPIC WIN';
  if (x >= 25) return 'MEGA WIN';
  if (x >= 10) return 'BIG WIN';
  return null;
}

export function SlotStage({
  round,
  turbo,
  skipped,
  onSkip,
  animating,
  bare = false,
}: {
  bare?: boolean;
  round: SlotRound | null;
  turbo: boolean;
  skipped: boolean;
  onSkip: () => void;
  animating: boolean;
}) {
  const idSeq = useRef(1);
  const tokenRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  const [cells, setCells] = useState<Cell[]>(() =>
    SAMPLE_GRID.map((sym, i) => ({ id: i + 1, sym, col: i % COLS, row: Math.floor(i / COLS), fx: '', delay: 0 }))
  );
  const [pops, setPops] = useState<Pop[]>([]);
  const [free, setFree] = useState(false);
  const [freeInfo, setFreeInfo] = useState<{ n: number; of: number; mult: number } | null>(null);
  const [bankedX, setBankedX] = useState(0);
  const [liveX, setLiveX] = useState(0);
  const [spinMult, setSpinMult] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);
  const [fallMs, setFallMs] = useState(560);
  const [burst, setBurst] = useState(0);
  const [shake, setShake] = useState(false);

  const sampleCells = () =>
    SAMPLE_GRID.map((sym, i): Cell => ({ id: idSeq.current++, sym, col: i % COLS, row: Math.floor(i / COLS), fx: '', delay: 0 }));

  const gridToCells = (grid: number[], startRow: (c: number, r: number) => number): Cell[] =>
    grid.map((sym, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      return { id: idSeq.current++, sym, col, row: startRow(col, row), fx: '', delay: col * 45 };
    });

  const showFinal = (r: SlotRound) => {
    const last = r.replay.spins[r.replay.spins.length - 1];
    const grid = last.steps[last.steps.length - 1].grid;
    setCells(gridToCells(grid, (_c, row) => row).map((c) => ({ ...c, delay: 0 })));
    setPops([]);
    setBanner(null);
    setFree(false);
    setFreeInfo(null);
    setSpinMult(null);
    setLiveX(0);
    setBankedX(r.totalX);
  };

  useEffect(() => {
    if (!round) {
      tokenRef.current.cancelled = true;
      setCells(sampleCells());
      setPops([]);
      setBanner(null);
      setFree(false);
      setFreeInfo(null);
      setSpinMult(null);
      setBankedX(0);
      setLiveX(0);
      return;
    }
    const token = { cancelled: false };
    tokenRef.current = token;
    if (reduced()) {
      showFinal(round);
      return;
    }
    const d = timing(turbo);
    setFallMs(d.fall);
    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<boolean>((resolve) => {
        if (token.cancelled) return resolve(false);
        timers.push(gTimeout(() => resolve(!token.cancelled), ms));
      });
    const frame = () => new Promise<void>((r) => gRaf(() => gRaf(() => r())));
    const { scale, spins } = round.replay;

    const run = async () => {
      setBankedX(0);
      setLiveX(0);
      setBanner(null);
      let banked = 0;
      let freeGranted = 0;
      let freePlayed = 0;
      for (let si = 0; si < spins.length; si++) {
        const spin = spins[si];
        setFree(spin.free);
        if (spin.free) {
          freePlayed++;
          setFreeInfo({ n: freePlayed, of: freeGranted, mult: Math.max(0, spin.freeMultiplier - spin.orbs.reduce((a, b) => a + b, 0)) });
        }
        setSpinMult(null);
        setLiveX(0);
        // New board drops in from above.
        let cur = gridToCells(spin.steps[0].grid, (_c, row) => row - ROWS);
        setCells(cur);
        setPops([]);
        soundFX.launch?.();
        await frame();
        if (token.cancelled) return;
        cur = cur.map((c) => ({ ...c, row: c.row + ROWS }));
        setCells(cur);
        if (!(await wait(d.drop))) return;

        let spinX = 0;
        for (let j = 0; j < spin.steps.length; j++) {
          const step = spin.steps[j];
          if (!step.wins.length) break;
          const removed = new Set(step.removed);
          const posOf = (c: Cell) => c.row * COLS + c.col;
          cur = cur.map((c) => (removed.has(posOf(c)) ? { ...c, fx: 'win' as const } : c));
          setCells(cur);
          const newPops: Pop[] = step.wins.map((w) => {
            const mine = step.grid.map((v, i) => (v === w.sym ? i : -1)).filter((i) => i >= 0);
            const cx = mine.reduce((a, i) => a + (i % COLS), 0) / mine.length;
            const cy = mine.reduce((a, i) => a + Math.floor(i / COLS), 0) / mine.length;
            return {
              id: idSeq.current++,
              text: `+${(w.pay * scale * round.bet).toFixed(2)}`,
              left: ((cx + 0.5) / COLS) * 100,
              top: ((cy + 0.5) / ROWS) * 100,
            };
          });
          setPops(newPops);
          spinX += step.stepWin * scale;
          setLiveX(spinX);
          soundFX.climbTick?.(1 + j * 0.35);
          if (!(await wait(d.hilite))) return;

          cur = cur.map((c) => (removed.has(posOf(c)) ? { ...c, fx: 'pop' as const } : c));
          setCells(cur);
          soundFX.pop?.();
          if (!(await wait(d.pop))) return;

          // Survivors fall, new symbols drop in from above.
          const next = spin.steps[j + 1].grid;
          const survivors = cur.filter((c) => !removed.has(posOf(c)));
          const rebuilt: Cell[] = [];
          for (let col = 0; col < COLS; col++) {
            const mine = survivors.filter((c) => c.col === col).sort((a, b) => b.row - a.row);
            mine.forEach((c, k) => rebuilt.push({ ...c, row: ROWS - 1 - k, fx: '', delay: 0 }));
            const fresh = ROWS - mine.length;
            for (let r = 0; r < fresh; r++) {
              rebuilt.push({ id: idSeq.current++, sym: next[r * COLS + col], col, row: r - ROWS, fx: '', delay: 0 });
            }
          }
          setPops([]);
          setCells(rebuilt);
          await frame();
          if (token.cancelled) return;
          cur = rebuilt.map((c) => (c.row < 0 ? { ...c, row: c.row + ROWS } : c));
          setCells(cur);
          if (!(await wait(d.fall))) return;
        }

        if (spin.baseWin > 0 && spin.multiplier > 1) {
          cur = cur.map((c) => (c.sym >= ORB_BASE ? { ...c, fx: 'win' as const } : c));
          setCells(cur);
          setSpinMult(spin.multiplier);
          setLiveX(spin.win * scale);
          soundFX.pegTick?.(3);
          if (!(await wait(d.orbs))) return;
          cur = cur.map((c) => ({ ...c, fx: '' as const }));
          setCells(cur);
        }
        if (spin.win > 0) {
          banked += spin.win * scale;
          setBankedX(banked);
          setLiveX(0);
          soundFX.win?.();
          if (!(await wait(d.bank))) return;
        }
        if (spin.awarded > 0) {
          freeGranted += spin.awarded;
          setBurst((b) => b + 1);
          setBanner({ title: `${spin.awarded} FREE SPINS`, sub: spin.free ? 'Retrigger!' : 'Hourglass bonus' });
          soundFX.cashOut?.();
          if (!(await wait(d.banner))) return;
          setBanner(null);
        }
        if (!(await wait(d.gap))) return;
      }
      setFree(false);
      setFreeInfo(null);
      setSpinMult(null);
      setBankedX(round.totalX);
      const label = bare ? null : bigLabel(round.totalX);
      if (label) {
        setBurst((b) => b + 1);
        setShake(true);
        gTimeout(() => setShake(false), 600);
        setBanner({ title: label, sub: `${fmtX(round.totalX)} · ${(round.totalX * round.bet).toFixed(2)} USDT` });
        if (!(await wait(1500))) return;
        setBanner(null);
      }
    };
    void run();
    return () => {
      token.cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // The round object is replaced for every new bet, keyed by round.key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.key]);

  useEffect(() => {
    if (skipped && round) {
      tokenRef.current.cancelled = true;
      showFinal(round);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipped]);

  const winNow = bankedX + liveX;
  const winShown = useCountUp(winNow, 500);

  return (
    <div className="space-y-2">
      <style>{CSS}</style>
      <SlotDefs />
      <div className={`sl-wrap ${bare ? 'sl-bare' : ''} ${free ? 'sl-free' : 'fx-breathe'} ${shake ? 'fx-shake' : ''}`}>
        <div className="sl-top">
          <span className="sl-title fx-title">Gilded Hourglass</span>
          <span className="flex items-center gap-1.5">
            {freeInfo && <span className="sl-chip">Free spin {freeInfo.n}/{Math.max(freeInfo.of, freeInfo.n)}</span>}
            {spinMult !== null && <span className="sl-chip hot">x{spinMult}</span>}
            {freeInfo && freeInfo.mult > 0 && spinMult === null && <span className="sl-chip hot">x{freeInfo.mult}</span>}
          </span>
        </div>
        <div className="sl-board">
          {cells.map((c) => (
            <div
              key={c.id}
              className="sl-cell"
              data-fx={c.fx || undefined}
              style={{
                left: `${(c.col * 100) / COLS}%`,
                width: `${100 / COLS}%`,
                height: `${100 / ROWS}%`,
                transform: `translateY(${c.row * 100}%)`,
                transitionDuration: `${fallMs}ms`,
                transitionDelay: `${c.delay}ms`,
                ['--t' as string]: `translateY(${c.row * 100}%)`,
              }}
            >
              <SlotSymbolIcon symbol={c.sym} />
            </div>
          ))}
          {pops.map((p) => (
            <div key={p.id} className="sl-pop" style={{ left: `${p.left}%`, top: `${p.top}%` }}>
              {p.text}
            </div>
          ))}
          <FxBurst fireKey={burst} />
          {banner && (
            <div className="sl-banner" role="status">
              <b>{banner.title}</b>
              <span>{banner.sub}</span>
            </div>
          )}
        </div>
        <div className="sl-bar">
          <div>
            <small>Win</small>
            <strong>
              {(winShown * (round?.bet ?? 0)).toFixed(2)} <span style={{ fontSize: 11, opacity: 0.7 }}>USDT</span>
            </strong>
          </div>
          {animating ? (
            <button type="button" className="sl-skip" onClick={onSkip}>
              Skip
            </button>
          ) : (
            <div style={{ textAlign: 'right' }}>
              <small>Multiplier</small>
              <strong>{winNow > 0 ? fmtX(winNow) : '—'}</strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Pay table + rules, shown under the slot. */
export function SlotPaytable({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const rows = useMemo(() => SYMBOLS, []);
  return (
    <PaytablePanel title="Pay table" defaultOpen={defaultOpen}>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {rows.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded-lg bg-black/30 px-2 py-1.5">
            <SlotSymbolIcon symbol={s.id} className="h-8 w-8 shrink-0" />
            <div className="flex flex-1 justify-between font-mono text-[11px] tabular-nums">
              <span title="8-9 symbols">{s.pay[0]}x</span>
              <span title="10-11 symbols">{s.pay[1]}x</span>
              <span title="12+ symbols">{s.pay[2]}x</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 text-center text-[10px] uppercase tracking-wider text-amber-200/70">
        <span>8-9</span>
        <span>10-11</span>
        <span>12+</span>
      </div>
      <ul className="mt-3 space-y-1 text-[11px] leading-relaxed text-[#e7d3ad]">
        <li className="flex items-center gap-2">
          <SlotSymbolIcon symbol={SCATTER} className="h-6 w-6 shrink-0" />
          4+ hourglasses anywhere start free spins (10, 12 or 15). 3+ during free spins add 5 more.
        </li>
        <li className="flex items-center gap-2">
          <SlotSymbolIcon symbol={ORB_BASE + 10} className="h-6 w-6 shrink-0" />
          Gold orbs multiply the win once tumbling ends. In free spins they add to a multiplier that stays.
        </li>
        <li>Symbols pay anywhere on the board. Winners vanish and new symbols fall until nothing pays.</li>
        <li>Maximum win {MAX_WIN_X.toLocaleString()}x your bet. Pay table values are multiples of your bet.</li>
      </ul>
    </PaytablePanel>
  );
}
