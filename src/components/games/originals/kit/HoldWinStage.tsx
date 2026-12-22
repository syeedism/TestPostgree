import { useEffect, useRef, useState } from 'react';
import {
  HW_COLS, HW_COIN_BASE, HW_JACKPOTS, HW_JP_BASE, HW_GRAND_X, HW_ROWS, HW_SYMBOLS, HW_START_RESPINS, HW_WILD,
} from '../../../../lib/holdWinConfig';
import { SlotDefs, SlotSymbolIcon } from './SlotSymbols';
import { FxBurst, PaytablePanel, SLOT_FX_CSS, useCountUp } from './SlotFx';
import { gTimeout } from '../../../../lib/gameSpeed';

export interface HoldWinReplay {
  scale: number;
  grid: number[];
  wins: { line: number; symbol: number; count: number; x: number; cells: number[] }[];
  lineX: number;
  feature: {
    start: { idx: number; code: number }[];
    respins: { landed: { idx: number; code: number }[]; left: number }[];
    filled: number;
    grand: boolean;
    total: number;
  } | null;
}

export interface HoldWinRound {
  key: number;
  replay: HoldWinReplay;
  bet: number;
  totalX: number;
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isCoin = (c: number) => c >= HW_COIN_BASE;

const T = { drop: 900, hilite: 1000, banner: 1700, respin: 750, grand: 2200, end: 900 };
const k = (turbo: boolean) => (turbo ? 0.45 : 1);

export function holdWinDurationMs(replay: HoldWinReplay, turbo: boolean): number {
  const m = k(turbo);
  let ms = T.drop * m;
  if (replay.wins.length) ms += T.hilite * m;
  if (replay.feature) {
    ms += T.banner * m + replay.feature.respins.length * T.respin * m + T.end * m;
    if (replay.feature.grand) ms += T.grand * m;
  }
  return Math.round(ms + 500);
}

const SAMPLE = [0, 3, 1, 8, 2, 4, 105, 5, 1, 3, 2, 0, 4, 110, 1];

/** Maps a grid code to the shared slot symbol artwork (pearl is symbol 7 there, the wild is the hourglass). */
function HwSymbol({ code }: { code: number }) {
  if (code >= HW_JP_BASE) {
    const jp = HW_JACKPOTS[code - HW_JP_BASE - 1];
    return (
      <svg viewBox="0 0 64 64" aria-label={`${jp.name} jackpot`}>
        <circle cx="32" cy="32" r="27" fill="url(#sl-orb)" stroke="#5a0f22" strokeWidth="3" />
        <circle cx="32" cy="32" r="21" fill="#7a1530" stroke="#fff3b0" strokeWidth="1.4" />
        <text x="32" y="30" textAnchor="middle" fontSize={jp.name.length > 4 ? 10 : 12} fontWeight="900" fontFamily="Outfit, sans-serif" fill="#ffe08a">
          {jp.name}
        </text>
        <text x="32" y="43" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="Outfit, sans-serif" fill="#fff">
          {jp.x}x
        </text>
      </svg>
    );
  }
  if (isCoin(code)) return <SlotSymbolIcon symbol={code} />;
  if (code === HW_WILD) return <SlotSymbolIcon symbol={8} />;
  return <SlotSymbolIcon symbol={code === 4 ? 7 : code} />;
}

interface Cell { idx: number; code: number; fx: '' | 'win' | 'land' | 'dim'; fresh: number }

const CSS = `
${SLOT_FX_CSS}
.hw-bare.hw-wrap,.hw-bare.hw-wrap.hw-hold{background:none;border:0;box-shadow:none;padding:0;overflow:visible}
.hw-bare.fx-breathe{animation:none}
.hw-bare .hw-title,.hw-bare .hw-bar button{display:none}
.hw-bare .hw-top{justify-content:center;margin-bottom:6px}
.hw-bare .hw-jp{background:linear-gradient(180deg,rgba(90,20,36,.85),rgba(30,6,14,.9));border-color:rgba(246,196,69,.6)}
.hw-bare .hw-board{border:clamp(6px,1.6vw,11px) solid transparent;border-radius:20px;background:radial-gradient(120% 100% at 50% 0%,rgba(255,214,102,.12),transparent 60%) padding-box,linear-gradient(#1a0710,#0d0407) padding-box,linear-gradient(135deg,#fff1b8,#c98a14 28%,#6b3f08 52%,#f6d77a 78%,#a8680c) border-box;box-shadow:0 0 0 2px #3a0c16,0 0 44px rgba(246,196,69,.28),0 24px 60px -18px rgba(0,0,0,.8),inset 0 0 36px rgba(0,0,0,.75)}
.hw-bare .hw-bar{justify-content:center;border-radius:999px;padding:5px 26px;width:fit-content;margin:10px auto 0;background:linear-gradient(180deg,rgba(0,0,0,.55),rgba(40,8,16,.55))}
.hw-bare .hw-bar strong{font-size:22px}
@keyframes hw-shine{0%{background-position:160% 0}60%,100%{background-position:-60% 0}}
@keyframes hw-ring{from{opacity:.9;transform:translate(-50%,-50%) scale(.2)}to{opacity:0;transform:translate(-50%,-50%) scale(2.4)}}
@keyframes hw-lockpulse{0%,100%{filter:drop-shadow(0 0 0 rgba(255,214,102,0))}50%{filter:drop-shadow(0 0 7px rgba(255,214,102,.85))}}
.hw-cell:not([data-fx]) svg,.hw-cell[data-fx=""] svg{animation:fx-bob 3.8s ease-in-out infinite}
.hw-cell[data-coin="1"]:after{content:"";position:absolute;inset:10%;border-radius:50%;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.5) 50%,transparent 65%);background-size:250% 100%;background-repeat:no-repeat;animation:hw-shine 3.4s ease-in-out infinite;pointer-events:none}
.hw-hold .hw-cell[data-coin="1"] svg{animation:hw-lockpulse 1.6s ease-in-out infinite}
.hw-ring{position:absolute;width:16%;aspect-ratio:1;border-radius:50%;border:3px solid #ffe08a;box-shadow:0 0 14px #ffd45a;animation:hw-ring .7s ease-out forwards;pointer-events:none}
.hw-wrap{position:relative;border-radius:22px;padding:10px;background:linear-gradient(160deg,#4a1322,#1d0910 60%,#120609);border:1px solid rgba(241,191,74,.45);box-shadow:0 18px 50px -18px rgba(214,40,60,.45),inset 0 0 0 1px rgba(255,236,170,.08);overflow:hidden}
.hw-wrap.hw-hold{background:linear-gradient(160deg,#5a3a08,#241404 60%,#120a02);border-color:rgba(255,214,102,.85);box-shadow:0 18px 60px -12px rgba(245,166,35,.6)}
.hw-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-family:Outfit,DM Sans,sans-serif}
.hw-title{font-weight:800;letter-spacing:.18em;font-size:11px;color:#f6d77a;text-transform:uppercase}
.hw-chip{font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;background:rgba(0,0,0,.35);border:1px solid rgba(241,191,74,.5);color:#ffe9a8;font-variant-numeric:tabular-nums}
.hw-chip.hot{background:linear-gradient(180deg,#f6c445,#d98a14);color:#4a0a18;border-color:#fff1b8}
.hw-jps{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px}
.hw-jp{text-align:center;border-radius:10px;padding:4px 2px;background:rgba(0,0,0,.35);border:1px solid rgba(241,191,74,.28);font-family:Outfit,sans-serif;line-height:1.1}
.hw-jp b{display:block;font-size:9px;letter-spacing:.14em;color:#f6d77a}
.hw-jp span{font-size:13px;font-weight:900;color:#fff4c4}
.hw-jp.on{animation:hw-glow .5s ease-in-out infinite alternate}
.hw-board{position:relative;width:100%;aspect-ratio:${HW_COLS}/${HW_ROWS};border-radius:14px;background:radial-gradient(120% 100% at 50% 0%,rgba(255,214,102,.1),transparent 60%),rgba(8,2,4,.55);box-shadow:inset 0 0 24px rgba(0,0,0,.6);overflow:hidden}
.hw-board:before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(241,191,74,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(241,191,74,.08) 1px,transparent 1px);background-size:calc(100%/${HW_COLS}) calc(100%/${HW_ROWS});pointer-events:none}
.hw-cell{position:absolute;box-sizing:border-box;padding:4%;transition:opacity .35s,filter .35s}
.hw-cell svg{width:100%;height:100%;display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55))}
.hw-cell[data-fresh="1"]{animation:hw-drop .55s cubic-bezier(.28,1.3,.52,1) both}
.hw-cell[data-fx="win"] svg{animation:hw-win .5s ease-in-out infinite;filter:drop-shadow(0 0 9px #ffd45a) drop-shadow(0 0 3px #fff)}
.hw-cell[data-fx="dim"]{opacity:.16;filter:grayscale(.6)}
.hw-cell[data-fx="land"]{animation:hw-land .6s cubic-bezier(.2,1.6,.4,1) both}
.hw-slot{position:absolute;box-sizing:border-box;padding:5%;pointer-events:none}
.hw-slot:after{content:"";display:block;width:100%;height:100%;border-radius:12px;border:1px dashed rgba(241,191,74,.3);box-sizing:border-box}
.hw-banner{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:radial-gradient(circle,rgba(40,8,16,.72),rgba(8,2,4,.88));z-index:5;animation:hw-banner .35s ease-out both;text-align:center}
.hw-banner b{font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(24px,7.5vw,44px);letter-spacing:.04em;color:#ffe08a;text-shadow:0 0 20px #d6283c,0 3px 0 #6b3f08}
.hw-banner span{font-size:12px;color:#ffd9de;letter-spacing:.16em;text-transform:uppercase}
.hw-pop{position:absolute;transform:translate(-50%,-50%);font-family:Outfit,sans-serif;font-weight:900;font-size:clamp(13px,3.4vw,20px);color:#fff4c4;text-shadow:0 0 8px #d6283c,0 2px 0 #4a0a18,0 0 14px #f6c445;animation:hw-float 1.1s ease-out forwards;pointer-events:none;white-space:nowrap;z-index:4}
.hw-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:7px 12px;border-radius:12px;background:rgba(0,0,0,.4);border:1px solid rgba(241,191,74,.3);font-family:Outfit,sans-serif}
.hw-bar small{display:block;font-size:9px;letter-spacing:.16em;color:#d9b866;text-transform:uppercase}
.hw-bar strong{font-size:18px;color:#fff4c4;font-variant-numeric:tabular-nums}
.hw-bar button{font-size:11px;font-weight:700;padding:5px 12px;border-radius:999px;border:1px solid rgba(241,191,74,.5);background:rgba(0,0,0,.4);color:#ffe9a8}
@keyframes hw-drop{from{transform:translateY(-130%);opacity:0}to{transform:none;opacity:1}}
@keyframes hw-win{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes hw-land{0%{transform:scale(.2) rotate(-25deg);opacity:0}70%{transform:scale(1.2)}100%{transform:none;opacity:1}}
@keyframes hw-banner{from{opacity:0;transform:scale(.9)}to{opacity:1;transform:none}}
@keyframes hw-float{from{opacity:1;transform:translate(-50%,-50%)}to{opacity:0;transform:translate(-50%,-190%)}}
@keyframes hw-glow{from{box-shadow:0 0 0 rgba(255,214,102,0)}to{box-shadow:0 0 16px rgba(255,214,102,.9);border-color:#ffe08a}}
@media (prefers-reduced-motion: reduce){.hw-cell,.hw-cell svg,.hw-jp.on{animation:none!important}}
`;

const sleep = (ms: number) => new Promise<void>((r) => gTimeout(r, ms));
const fmt = (n: number) => (n >= 100 ? n.toFixed(2) : n.toFixed(3).replace(/0$/, ''));

export function HoldWinStage({
  round, turbo, skipped, onSkip, animating, bare = false,
}: {
  bare?: boolean;
  round: HoldWinRound | null;
  turbo: boolean;
  skipped: boolean;
  onSkip: () => void;
  animating: boolean;
}) {
  const tok = useRef({ cancelled: false });
  const [cells, setCells] = useState<Cell[]>(() => SAMPLE.map((code, idx) => ({ idx, code, fx: '', fresh: 0 })));
  const [hold, setHold] = useState(false);
  const [respins, setRespins] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);
  const [pops, setPops] = useState<{ id: number; text: string; left: number; top: number }[]>([]);
  const [jpOn, setJpOn] = useState<number | null>(null);
  const popId = useRef(1);
  const [burst, setBurst] = useState(0);
  const [shake, setShake] = useState(false);
  const [rings, setRings] = useState<{ id: number; left: number; top: number }[]>([]);

  const showFinal = (r: HoldWinRound) => {
    const grid = r.replay.grid.slice();
    const f = r.replay.feature;
    if (f) {
      for (const rs of f.respins) for (const l of rs.landed) grid[l.idx] = l.code;
    }
    setCells(grid.map((code, idx) => ({ idx, code, fx: f && !isCoin(code) ? 'dim' : '', fresh: 0 })));
    setHold(false);
    setRespins(null);
    setBanner(null);
    setPops([]);
  };

  useEffect(() => {
    if (!round) {
      tok.current.cancelled = true;
      setCells(SAMPLE.map((code, idx) => ({ idx, code, fx: '', fresh: 0 })));
      setHold(false);
      setRespins(null);
      setBanner(null);
      setPops([]);
      setJpOn(null);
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
    const popAt = (idx: number, text: string) => {
      const id = popId.current++;
      setPops((p) => [...p, { id, text, left: ((idx % HW_COLS) + 0.5) * (100 / HW_COLS), top: (Math.floor(idx / HW_COLS) + 0.5) * (100 / HW_ROWS) }]);
      gTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1200);
    };
    (async () => {
      const r = round.replay;
      setHold(false);
      setRespins(null);
      setBanner(null);
      setJpOn(null);
      setCells(r.grid.map((code, idx) => ({ idx, code, fx: '', fresh: 1 })));
      if (!(await wait(T.drop))) return;
      if (r.wins.length) {
        const hit = new Set<number>();
        for (const w of r.wins) w.cells.forEach((i) => hit.add(i));
        setCells((cs) => cs.map((c) => ({ ...c, fresh: 0, fx: hit.has(c.idx) ? 'win' : '' })));
        for (const w of r.wins) popAt(w.cells[Math.floor(w.cells.length / 2)], `+${fmt(w.x * round.bet * r.scale)}`);
        if (!(await wait(T.hilite))) return;
        setCells((cs) => cs.map((c) => ({ ...c, fx: '' })));
      }
      const f = r.feature;
      if (!f) return;
      setBurst((b) => b + 1);
      setBanner({ title: 'HOLD & WIN', sub: `${f.start.length} coins locked · ${HW_START_RESPINS} respins` });
      if (!(await wait(T.banner))) return;
      setBanner(null);
      setHold(true);
      setRespins(HW_START_RESPINS);
      setCells((cs) => cs.map((c) => ({ ...c, fresh: 0, fx: isCoin(c.code) ? '' : 'dim' })));
      for (const rs of f.respins) {
        if (!(await wait(T.respin))) return;
        if (rs.landed.length) {
          setCells((cs) =>
            cs.map((c) => {
              const l = rs.landed.find((x) => x.idx === c.idx);
              return l ? { idx: c.idx, code: l.code, fx: 'land', fresh: 0 } : c.fx === 'land' ? { ...c, fx: '' } : c;
            })
          );
          for (const l of rs.landed) {
            const rid = popId.current++;
            setRings((rr) => [...rr, { id: rid, left: ((l.idx % HW_COLS) + 0.5) * (100 / HW_COLS), top: (Math.floor(l.idx / HW_COLS) + 0.5) * (100 / HW_ROWS) }]);
            gTimeout(() => setRings((rr) => rr.filter((x) => x.id !== rid)), 800);
            if (l.code >= HW_JP_BASE) {
              setBurst((b) => b + 1);
              setJpOn(l.code - HW_JP_BASE);
              popAt(l.idx, HW_JACKPOTS[l.code - HW_JP_BASE - 1].name);
            }
          }
        } else {
          setCells((cs) => cs.map((c) => (c.fx === 'land' ? { ...c, fx: '' } : c)));
        }
        setRespins(rs.left);
      }
      if (!(await wait(T.end))) return;
      setCells((cs) => cs.map((c) => (c.fx === 'land' ? { ...c, fx: '' } : c)));
      if (f.grand) {
        setJpOn(0);
        setBurst((b) => b + 1);
        setShake(true);
        gTimeout(() => setShake(false), 600);
        setBanner({ title: 'GRAND JACKPOT', sub: `Vault full · ${HW_GRAND_X}x` });
        await wait(T.grand);
      }
      setRespins(null);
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
  const empty = hold ? cells.filter((c) => !isCoin(c.code)) : [];

  return (
    <div className="relative">
      <style>{CSS}</style>
      <SlotDefs />
      <div className={`hw-wrap ${bare ? 'hw-bare' : ''} ${hold ? 'hw-hold' : 'fx-breathe'} ${shake ? 'fx-shake' : ''}`}>
        <div className="hw-top">
          <span className="hw-title fx-title">Hourglass Vault</span>
          {respins !== null && <span className="hw-chip hot">Respins {respins}</span>}
        </div>
        <div className="hw-jps">
          {[...HW_JACKPOTS.map((j) => ({ n: j.name, x: j.x, t: j.tier })), { n: 'GRAND', x: HW_GRAND_X, t: 0 }].map((j) => (
            <div key={j.n} className={`hw-jp ${jpOn === j.t ? 'on' : ''}`}>
              <b>{j.n}</b>
              <span>{j.x}x</span>
            </div>
          ))}
        </div>
        <div className="hw-board">
          {empty.map((c) => (
            <div key={`s${c.idx}`} className="hw-slot" style={{ left: `${(c.idx % HW_COLS) * (100 / HW_COLS)}%`, top: `${Math.floor(c.idx / HW_COLS) * (100 / HW_ROWS)}%`, width: `${100 / HW_COLS}%`, height: `${100 / HW_ROWS}%` }} />
          ))}
          {cells.map((c) => (
            <div
              key={c.idx}
              className="hw-cell"
              data-fx={c.fx || undefined}
              data-coin={isCoin(c.code) ? 1 : undefined}
              data-fresh={c.fresh || undefined}
              style={{
                left: `${(c.idx % HW_COLS) * (100 / HW_COLS)}%`,
                top: `${Math.floor(c.idx / HW_COLS) * (100 / HW_ROWS)}%`,
                width: `${100 / HW_COLS}%`,
                height: `${100 / HW_ROWS}%`,
                animationDelay: c.fresh ? `${(c.idx % HW_COLS) * 70}ms` : undefined,
              }}
            >
              <HwSymbol code={c.code} />
            </div>
          ))}
          {rings.map((r) => (
            <div key={r.id} className="hw-ring" style={{ left: `${r.left}%`, top: `${r.top}%` }} />
          ))}
          <FxBurst fireKey={burst} />
          {pops.map((p) => (
            <div key={p.id} className="hw-pop" style={{ left: `${p.left}%`, top: `${p.top}%` }}>
              {p.text}
            </div>
          ))}
          {banner && (
            <div className="hw-banner" role="status">
              <b>{banner.title}</b>
              <span>{banner.sub}</span>
            </div>
          )}
        </div>
        <div className="hw-bar">
          <div>
            <small>Win</small>
            <strong>{animating ? '···' : win.toFixed(2)} <span style={{ fontSize: 11 }}>USDT</span></strong>
          </div>
          {animating && (
            <button type="button" onClick={onSkip}>
              Skip
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function HoldWinPaytable({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <PaytablePanel title="Paytable · 10 lines · x total bet" defaultOpen={defaultOpen}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {HW_SYMBOLS.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <div className="h-7 w-7 shrink-0">
              <HwSymbol code={s.id} />
            </div>
            <span className="font-mono text-[11px] opacity-80">{s.pays.map((p) => +(p / 10).toFixed(2)).join(' / ')}x</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 shrink-0">
            <HwSymbol code={HW_WILD} />
          </div>
          <span className="opacity-80">Wild (reels 2-4)</span>
        </div>
      </div>
      <p className="mt-2 opacity-70">
        Land 6+ gold coins to start HOLD &amp; WIN: coins lock, 3 respins, every new coin resets the respins. Jackpots MINI 20x, MINOR 50x,
        MAJOR 250x; fill all 15 cells for the GRAND {HW_GRAND_X}x. Max win 3000x.
      </p>
    </PaytablePanel>
  );
}
