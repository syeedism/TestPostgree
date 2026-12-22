import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { tickerMs } from '../RevealStage';
import { gRaf, gNow } from '../../../../lib/gameSpeed';

export interface LimboRound {
  key: number;
  result: number;
  target: number;
  won: boolean;
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** How long the reveal takes (parent waits this long before settling the balance). */
export function limboDurationMs(result: number): number {
  return reduced() ? 0 : tickerMs(result) + 450;
}

const CSS = `
.lm-wrap{position:relative;display:grid;grid-template-columns:84px 1fr;gap:16px;align-items:stretch;padding:18px 16px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 90% at 50% 0%,#2b1d0d,#0f0b07 70%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.7)}
.lm-wrap.lm-lose{animation:lm-shake .5s both}
.lm-gauge{position:relative;height:240px;border-radius:14px;background:#120d08;box-shadow:inset 0 2px 8px rgba(0,0,0,.9),0 0 0 1px rgba(229,169,60,.25);overflow:hidden}
.lm-fill{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(0deg,#7a4a10,#E5A93C 60%,#fff0b8);box-shadow:0 0 22px rgba(229,169,60,.8);border-radius:0 0 14px 14px}
.lm-fill.lm-w{background:linear-gradient(0deg,#0b6b3d,#34d399 60%,#d9ffee);box-shadow:0 0 26px rgba(52,211,153,.85)}
.lm-fill.lm-l{background:linear-gradient(0deg,#6e1d15,#e55b4d 60%,#ffc2b8);box-shadow:0 0 22px rgba(229,91,77,.7)}
.lm-fill::before{content:"";position:absolute;top:-3px;left:0;right:0;height:6px;background:#fff;opacity:.85;filter:blur(2px)}
.lm-tick{position:absolute;left:0;right:0;border-top:1px solid rgba(255,255,255,.1);font:600 9px ui-monospace,monospace;color:rgba(244,240,232,.45);padding-left:4px}
.lm-target{position:absolute;left:-2px;right:-2px;border-top:2px dashed #F8D98B;z-index:3;filter:drop-shadow(0 0 4px rgba(248,217,139,.8))}
.lm-target span{position:absolute;right:4px;top:-17px;font:800 10px ui-monospace,monospace;color:#1a1206;background:#F8D98B;border-radius:6px;padding:1px 5px}
.lm-num{font:900 clamp(48px,11vw,84px)/1 'Outfit',system-ui,sans-serif;font-variant-numeric:tabular-nums;text-shadow:0 0 24px currentColor}
.lm-pop{animation:lm-pop .5s cubic-bezier(.2,.9,.3,1.4)}
.lm-bit{position:absolute;left:42px;width:7px;height:7px;border-radius:50%;background:#ffe08a;box-shadow:0 0 10px #f4c24d;animation:lm-bit 1s ease-out both;pointer-events:none}
@keyframes lm-pop{0%{transform:scale(.8)}100%{transform:scale(1)}}
@keyframes lm-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@keyframes lm-bit{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@media (prefers-reduced-motion:reduce){.lm-wrap.lm-lose,.lm-pop,.lm-bit{animation:none!important}}
`;

const BITS = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const r = 40 + (i % 4) * 22;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r) };
});

const TICKS = [1.5, 2, 3, 5, 10, 25, 50, 100, 500, 1000, 10000, 100000, 1000000];

const fmt = (v: number) => (v >= 1000 ? `${Math.round(v).toLocaleString('en-US')}x` : `${v.toFixed(2)}x`);

/** Limbo: a gold meter shoots up a log scale toward the result, past or short of your target line. Visual only. */
export function LimboStage({ round, target }: { round: LimboRound | null; target: number }) {
  const [value, setValue] = useState(1);
  const [done, setDone] = useState(false);
  const raf = useRef<number | null>(null);
  const lastBucket = useRef(-1);

  useEffect(() => {
    if (!round) {
      setValue(1);
      setDone(false);
      return;
    }
    const dur = reduced() ? 0 : tickerMs(round.result);
    lastBucket.current = -1;
    if (dur <= 0) {
      setValue(round.result);
      setDone(true);
      return;
    }
    setDone(false);
    setValue(1);
    soundFX.launch();
    const t0 = gNow();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const v = Math.exp(Math.log(Math.max(1, round.result)) * e);
      setValue(v);
      const b = Math.floor(Math.log(v) * 6);
      if (b !== lastBucket.current && p < 1) {
        lastBucket.current = b;
        soundFX.climbTick(v);
      }
      if (p < 1) raf.current = gRaf(step);
      else {
        setValue(round.result);
        setDone(true);
        if (round.won) soundFX.cashOut();
        else soundFX.bust();
      }
    };
    raf.current = gRaf(step);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = round ? round.target : target;
  const top = Math.max(t, round?.result ?? 1, 2) * 1.35;
  const pct = (v: number) => Math.min(100, Math.max(0, (Math.log(Math.max(1, v)) / Math.log(top)) * 100));
  const ticks = TICKS.filter((v) => v < top * 0.9).filter((_, i, a) => a.length <= 6 || i % Math.ceil(a.length / 6) === 0);
  const won = Boolean(round?.won);
  const nearMiss = done && round && !round.won && round.result >= round.target * 0.85;
  const color = !round ? 'text-[#F4F0E8]/60' : !done ? 'text-[#E5A93C]' : won ? 'text-emerald-300' : 'text-[#ff7c6c]';

  return (
    <div className={`lm-wrap ${done && round && !won ? 'lm-lose' : ''}`} role="img" aria-label="Limbo meter">
      <style>{CSS}</style>
      <div className="lm-gauge">
        {ticks.map((v) => (
          <div key={v} className="lm-tick" style={{ bottom: `${pct(v)}%` }}>
            {v}x
          </div>
        ))}
        <div className={`lm-fill ${done ? (won ? 'lm-w' : 'lm-l') : ''}`} style={{ height: `${round ? pct(value) : 0}%` }} />
        <div className="lm-target" style={{ bottom: `${pct(t)}%` }}>
          <span>{fmt(t)}</span>
        </div>
      </div>
      <div className="relative flex flex-col items-center justify-center text-center gap-2">
        <div className={`lm-num ${color} ${done ? 'lm-pop' : ''}`}>{round ? fmt(value) : '—'}</div>
        <div className="text-[11px] font-black tracking-[.18em] uppercase text-[#F4F0E8]/60">
          {!round ? `Beat ${fmt(t)} to win` : !done ? 'Rolling…' : won ? `You beat ${fmt(round.target)}` : nearMiss ? 'So close!' : `Target ${fmt(round.target)} missed`}
        </div>
        {done && won && BITS.map((b, i) => <span key={i} className="lm-bit" style={{ top: '40%', left: '50%', ['--dx' as never]: `${b.dx}px`, ['--dy' as never]: `${b.dy}px` }} />)}
      </div>
    </div>
  );
}
