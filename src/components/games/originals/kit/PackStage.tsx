import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout } from '../../../../lib/gameSpeed';

export interface PackRound {
  key: number;
  tier: string;
  rarity: string;
  multiplier: number;
}

const SHAKE_MS = 1150;
const REVEAL_MS = 2500;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function packDurationMs(): number {
  return reduced() ? 0 : REVEAL_MS + 300;
}

const RARITY: Record<string, { c: string; glow: string; label: string }> = {
  common: { c: '#9aa0a6', glow: 'rgba(154,160,166,.7)', label: 'COMMON' },
  uncommon: { c: '#4be39a', glow: 'rgba(75,227,154,.8)', label: 'UNCOMMON' },
  rare: { c: '#5aa8ff', glow: 'rgba(90,168,255,.85)', label: 'RARE' },
  epic: { c: '#b36bff', glow: 'rgba(179,107,255,.9)', label: 'EPIC' },
  mythic: { c: '#ffd25a', glow: 'rgba(255,210,90,1)', label: 'MYTHIC' },
  legendary: { c: '#ff9a3c', glow: 'rgba(255,154,60,1)', label: 'LEGENDARY' },
};
const TIER: Record<string, [string, string]> = {
  bronze: ['#e0975a', '#7a3f12'],
  standard: ['#e3e6ea', '#6b7480'],
  gold: ['#ffd96a', '#a8701a'],
  apex: ['#b36bff', '#2a0f4a'],
};

const CSS = `
.pk-stage{position:relative;height:300px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 100% at 50% 100%,#2b1d0d,#0b0805 75%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;perspective:800px}
.pk-pack{position:relative;width:140px;height:200px}
.pk-pack.pk-idle{animation:pk-bob 2.4s ease-in-out infinite}
.pk-pack.pk-shake{animation:pk-shake ${SHAKE_MS}ms ease-in both}
.pk-half{position:absolute;left:0;right:0;height:50%;overflow:hidden}
.pk-half.top{top:0}.pk-half.bot{bottom:0}
.pk-half.top.pk-open{animation:pk-top .7s cubic-bezier(.3,0,.8,.6) both}
.pk-half.bot.pk-open{animation:pk-bot .7s cubic-bezier(.3,0,.8,.6) both}
.pk-half>svg{position:absolute;left:0;width:140px;height:200px}
.pk-half.bot>svg{bottom:0}
.pk-rays{position:absolute;left:50%;top:50%;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;background:repeating-conic-gradient(from 0deg,var(--rc) 0 6deg,transparent 6deg 18deg);-webkit-mask:radial-gradient(circle,#000 8%,transparent 68%);mask:radial-gradient(circle,#000 8%,transparent 68%);animation:pk-rays 6s linear infinite,pk-fade .5s both;opacity:.85;pointer-events:none}
.pk-flash{position:absolute;inset:0;background:#fff;animation:pk-flash .5s ease-out both;pointer-events:none;z-index:6}
.pk-card{position:absolute;width:130px;height:180px;border-radius:14px;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;animation:pk-card .75s cubic-bezier(.2,1.2,.3,1) both;border:3px solid var(--rc);background:linear-gradient(160deg,#241a10,#0c0805);box-shadow:0 0 36px var(--rg),inset 0 0 24px rgba(255,255,255,.08)}
.pk-spark{position:absolute;left:50%;top:50%;width:6px;height:6px;border-radius:50%;background:var(--rc);box-shadow:0 0 10px var(--rg);animation:pk-spark 1s ease-out both;pointer-events:none}
@keyframes pk-bob{50%{transform:translateY(-10px) rotate(1deg)}}
@keyframes pk-shake{0%{transform:translate(0) rotate(0)}15%{transform:translate(-3px,0) rotate(-2deg)}30%{transform:translate(4px,-2px) rotate(3deg)}45%{transform:translate(-6px,2px) rotate(-4deg)}60%{transform:translate(7px,-3px) rotate(5deg) scale(1.04)}80%{transform:translate(-9px,3px) rotate(-6deg) scale(1.08)}100%{transform:translate(9px,-3px) rotate(6deg) scale(1.12)}}
@keyframes pk-top{to{transform:translateY(-190px) rotate(-24deg);opacity:0}}
@keyframes pk-bot{to{transform:translateY(190px) rotate(18deg);opacity:0}}
@keyframes pk-rays{to{transform:rotate(360deg)}}
@keyframes pk-fade{from{opacity:0}to{opacity:.85}}
@keyframes pk-flash{from{opacity:.9}to{opacity:0}}
@keyframes pk-card{from{transform:translateY(40px) rotateY(180deg) scale(.4);opacity:0}to{transform:none;opacity:1}}
@keyframes pk-spark{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@media (prefers-reduced-motion:reduce){.pk-pack,.pk-half.pk-open,.pk-rays,.pk-card,.pk-flash,.pk-spark{animation:none!important}}
`;

function PackArt({ tier }: { tier: string }) {
  const [a, b] = TIER[tier] ?? TIER.standard;
  return (
    <svg viewBox="0 0 140 200" aria-hidden="true">
      <defs>
        <linearGradient id={`pk-${tier}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".55" stopColor={b} />
          <stop offset="1" stopColor={a} />
        </linearGradient>
      </defs>
      <rect x="6" y="4" width="128" height="192" rx="12" fill={`url(#pk-${tier})`} stroke="#fff7d0" strokeWidth="3" />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} x1={14 + i * 10} y1="4" x2={14 + i * 10} y2="196" stroke="rgba(255,255,255,.12)" strokeWidth="3" />
      ))}
      <path d="M70 62l11 24 26 3-19 18 5 26-23-13-23 13 5-26-19-18 26-3z" fill="rgba(255,255,255,.85)" stroke="rgba(0,0,0,.35)" strokeWidth="2" />
      <text x="70" y="172" textAnchor="middle" fontSize="15" fontWeight="900" fontFamily="ui-monospace,monospace" fill="rgba(0,0,0,.65)">
        {tier.toUpperCase()}
      </text>
    </svg>
  );
}

/** Premium Packs: the foil pack shakes, bursts open in a flash of rarity-coloured light and reveals the card. Visual only. */
export function PackStage({ round, tier }: { round: PackRound | null; tier: string }) {
  const [phase, setPhase] = useState<'idle' | 'shake' | 'open' | 'done'>('idle');
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setPhase('idle');
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    if (reduced()) {
      setPhase('done');
      return;
    }
    setPhase('shake');
    soundFX.launch();
    const ticks = [150, 350, 520, 680, 820, 940, 1040, 1110].map((ms, i) => gTimeout(() => soundFX.pegTick(i * 2), ms));
    const t1 = gTimeout(() => {
      setPhase('open');
      soundFX.pop();
      soundFX.plinkoLand(round.multiplier >= 3 ? 12 : round.multiplier);
    }, SHAKE_MS);
    const t2 = gTimeout(() => {
      setPhase('done');
      if (round.multiplier >= 1) soundFX.cashOut();
    }, REVEAL_MS - 500);
    return () => [...ticks, t1, t2].forEach(window.clearTimeout);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = RARITY[round?.rarity ?? ''] ?? RARITY.common;
  const style = { ['--rc' as never]: r.c, ['--rg' as never]: r.glow };
  const opened = phase === 'open' || phase === 'done';
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const d = 90 + (i % 3) * 30;
    return { dx: Math.round(Math.cos(a) * d), dy: Math.round(Math.sin(a) * d) };
  });

  return (
    <div className="pk-stage" style={style} role="img" aria-label="Mystery pack">
      <style>{CSS}</style>
      {opened && <div className="pk-rays" />}
      {phase === 'open' && <div className="pk-flash" />}
      {!opened ? (
        <div className={`pk-pack ${phase === 'shake' ? 'pk-shake' : 'pk-idle'}`} style={phase === 'shake' ? { filter: `drop-shadow(0 0 18px ${(TIER[round?.tier ?? tier] ?? TIER.standard)[0]})` } : undefined}>
          <PackArt tier={round?.tier ?? tier} />
        </div>
      ) : (
        <>
          <div className="pk-pack" style={{ position: 'absolute', pointerEvents: 'none' }}>
            <div className="pk-half top pk-open">
              <PackArt tier={round?.tier ?? tier} />
            </div>
            <div className="pk-half bot pk-open">
              <PackArt tier={round?.tier ?? tier} />
            </div>
          </div>
          <div className="pk-card">
            <div className="text-[10px] font-black tracking-[.25em]" style={{ color: r.c }}>
              {r.label}
            </div>
            <div className="text-3xl font-black font-mono" style={{ color: '#fff7d0', textShadow: `0 0 18px ${r.glow}` }}>
              {round?.multiplier}x
            </div>
          </div>
          {sparks.map((s, i) => (
            <span key={i} className="pk-spark" style={{ ['--dx' as never]: `${s.dx}px`, ['--dy' as never]: `${s.dy}px` }} />
          ))}
        </>
      )}
      <div className="absolute inset-x-0 bottom-3 text-center text-[11px] font-black tracking-[.2em] uppercase text-[#c9b88f]">
        {!round ? `${tier} pack — open it` : phase === 'shake' ? 'Opening…' : `${r.label} · ${round.multiplier}x`}
      </div>
    </div>
  );
}
