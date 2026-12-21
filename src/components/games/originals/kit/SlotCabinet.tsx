import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Info, Zap, Repeat, X } from 'lucide-react';
import type { ClientUser, WalletType } from '../../../../types';
import { formatCryptoAmount } from '../../../CryptoIcon';
import { SLOT_FX_CSS } from './SlotFx';
import { BrandIntro, STUDIO_INTRO_SRC } from '../../../BrandIntro';

/**
 * Full-screen slot "cabinet": themed backdrop, ornate reel frame, a Pragmatic-style bottom control bar
 * (credit, bet, big spin button, turbo, autoplay, info) and a big-win celebration. Any slot can reuse it:
 * pass the reel stage as children and wire the spin/skip callbacks.
 */
export interface CabinetResult {
  multiplier: number;
  payout: number;
  won: boolean;
}

interface SlotCabinetProps {
  title: string;
  accent?: 'crimson' | 'gold' | 'forge';
  /** Width / height of the reel board, and the pixels of the stage that are not board (jackpots, win plate). */
  aspect: number;
  chromeH: number;
  children: ReactNode;
  paytable: ReactNode;
  user: ClientUser | null;
  walletType: WalletType;
  onWalletType: (w: WalletType) => void;
  bet: number;
  setBet: (n: number) => void;
  minBet: number;
  maxBet: number;
  busy: boolean;
  animating: boolean;
  onSpin: () => void;
  onSkip: () => void;
  turbo: boolean;
  setTurbo: (b: boolean) => void;
  result: CabinetResult | null;
  error: string;
  rtp: string;
  onExit?: () => void;
}

const BET_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const AUTO_STEPS = [10, 25, 50, 100];

function balanceOf(user: ClientUser | null, w: WalletType): number {
  if (!user) return 0;
  if (w === 'rain') return user.rainBalanceUsdt ?? 0;
  if (w === 'bonus') return user.bonusBalanceUsdt ?? 0;
  return user.balances?.USDT ?? 0;
}

const DUST = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 2 + ((i * 5) % 4),
  dur: 9 + ((i * 7) % 9),
  delay: -((i * 3) % 14),
  drift: ((i * 13) % 40) - 20,
}));
const COINS = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 29) % 100,
  size: 14 + ((i * 11) % 16),
  dur: 1.6 + ((i * 7) % 12) / 10,
  delay: ((i * 5) % 14) / 10,
}));

const TIERS = [
  { min: 200, label: 'EPIC WIN' },
  { min: 50, label: 'MEGA WIN' },
  { min: 15, label: 'BIG WIN' },
];
const tierOf = (x: number) => TIERS.find((t) => x >= t.min)?.label ?? null;

const CSS = `
${SLOT_FX_CSS}
.cab{position:fixed;inset:0;z-index:95;display:flex;flex-direction:column;color:#f3e3c2;font-family:Outfit,DM Sans,system-ui,sans-serif;overflow:hidden;background:var(--cab-bg)}
.cab[data-accent="crimson"]{--cab-bg:radial-gradient(120% 80% at 50% 0%,#5a1426 0%,#2a0a14 45%,#0d0407 100%);--cab-glow:214,40,60}
.cab[data-accent="forge"]{--cab-bg:radial-gradient(120% 80% at 50% 0%,#3a2a22 0%,#1b1c22 45%,#07080b 100%);--cab-glow:240,138,60}
.cab[data-accent="gold"]{--cab-bg:radial-gradient(120% 80% at 50% 0%,#5c3a08 0%,#2a1a04 45%,#0b0702 100%);--cab-glow:246,196,69}
.cab-bg{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.cab-orb{position:absolute;border-radius:50%;filter:blur(60px);background:rgba(var(--cab-glow),.35);animation:cab-orb 9s ease-in-out infinite alternate}
.cab-orb.a{width:55vmax;height:55vmax;left:-18vmax;top:-20vmax}
.cab-orb.b{width:45vmax;height:45vmax;right:-14vmax;bottom:-18vmax;background:rgba(246,196,69,.2);animation-duration:12s}
.cab-glass{position:absolute;left:50%;top:50%;width:min(80vmin,620px);transform:translate(-50%,-52%);opacity:.07;animation:cab-orb 14s ease-in-out infinite alternate}
.cab-vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(0,0,0,.65) 100%)}
.cab-dust{position:absolute;bottom:-10px;border-radius:50%;background:#ffd98a;box-shadow:0 0 8px rgba(255,214,102,.9);animation:cab-rise linear infinite;opacity:0}
@keyframes cab-orb{from{transform:translate(0,0) scale(1)}to{transform:translate(4%,3%) scale(1.12)}}
.cab-glass{animation-name:cab-glass}
@keyframes cab-glass{from{transform:translate(-50%,-52%) scale(1)}to{transform:translate(-50%,-50%) scale(1.06)}}
@keyframes cab-rise{0%{opacity:0;transform:translate(0,0)}10%{opacity:.9}90%{opacity:.6}100%{opacity:0;transform:translate(var(--dx),-105vh)}}
.cab-top{position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;padding-top:max(10px,env(safe-area-inset-top))}
.cab-ico{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;background:linear-gradient(180deg,rgba(255,236,170,.18),rgba(0,0,0,.45));border:1px solid rgba(246,196,69,.55);color:#ffe9a8;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.45)}
.cab-ico:hover{filter:brightness(1.2)}
.cab-title{font-weight:900;letter-spacing:.28em;font-size:clamp(12px,2.6vw,17px);text-transform:uppercase;text-align:center;line-height:1.15}
.cab-title small{display:block;font-size:9px;letter-spacing:.3em;color:#d9b866;-webkit-text-fill-color:#d9b866;margin-top:2px}
.cab-stagebox{position:relative;z-index:2;flex:1;min-height:0;container-type:size;display:flex;align-items:center;justify-content:center}
.cab-hud{position:relative;z-index:3;padding:10px 12px;padding-bottom:max(12px,env(safe-area-inset-bottom));background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.72) 35%);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px}
.cab-stat{display:flex;gap:10px;align-items:center}
.cab-box{border-radius:14px;padding:6px 12px;background:linear-gradient(180deg,rgba(0,0,0,.55),rgba(40,8,16,.6));border:1px solid rgba(246,196,69,.4);min-width:92px}
.cab-box small{display:block;font-size:9px;letter-spacing:.22em;color:#d9b866;text-transform:uppercase}
.cab-box strong{display:block;font-size:clamp(14px,3.6vw,19px);font-weight:900;color:#fff4c4;font-variant-numeric:tabular-nums;white-space:nowrap}
.cab-bet{display:flex;align-items:center;gap:6px}
.cab-step{width:30px;height:30px;border-radius:50%;border:1px solid rgba(246,196,69,.6);background:rgba(0,0,0,.5);color:#ffe9a8;font-weight:900;font-size:17px;line-height:1;cursor:pointer}
.cab-step:disabled{opacity:.35;cursor:not-allowed}
.cab-spinwrap{display:flex;align-items:center;justify-content:center;gap:12px}
.cab-spin{position:relative;width:clamp(76px,19vw,104px);height:clamp(76px,19vw,104px);border-radius:50%;border:0;cursor:pointer;color:#4a0a18;background:radial-gradient(circle at 35% 28%,#fff6c9,#f6c445 45%,#b8740c 100%);box-shadow:0 0 0 4px #5a3a08,0 0 0 6px #f6d77a,0 0 30px rgba(246,196,69,.55),0 10px 24px rgba(0,0,0,.6),inset 0 -6px 12px rgba(107,63,8,.55);display:flex;align-items:center;justify-content:center;flex-direction:column;transition:transform .12s}
.cab-spin:active{transform:scale(.94)}
.cab-spin svg.sp{width:52%;height:52%}
.cab-spin.busy svg.sp{animation:cab-rot 1s linear infinite}
.cab-spin.idle:not(:disabled){animation:cab-pulse 2.2s ease-in-out infinite}
.cab-spin .lbl{font-size:10px;font-weight:900;letter-spacing:.12em}
@keyframes cab-rot{to{transform:rotate(360deg)}}
@keyframes cab-pulse{0%,100%{box-shadow:0 0 0 4px #5a3a08,0 0 0 6px #f6d77a,0 0 26px rgba(246,196,69,.45),0 10px 24px rgba(0,0,0,.6),inset 0 -6px 12px rgba(107,63,8,.55)}50%{box-shadow:0 0 0 4px #5a3a08,0 0 0 6px #fff1b8,0 0 46px rgba(246,196,69,.9),0 10px 24px rgba(0,0,0,.6),inset 0 -6px 12px rgba(107,63,8,.55)}}
.cab-side{display:flex;justify-content:flex-end;align-items:center;gap:8px}
.cab-tog{display:inline-flex;flex-direction:column;align-items:center;gap:2px;min-width:54px;padding:6px 8px;border-radius:12px;background:rgba(0,0,0,.5);border:1px solid rgba(246,196,69,.35);color:#e7d3ad;font-size:9px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;cursor:pointer}
.cab-tog[data-on="1"]{background:linear-gradient(180deg,#f6c445,#d98a14);color:#4a0a18;border-color:#fff1b8}
.cab-pop{position:absolute;bottom:calc(100% + 8px);right:12px;z-index:6;display:flex;gap:6px;padding:8px;border-radius:14px;background:rgba(20,6,10,.96);border:1px solid rgba(246,196,69,.5);box-shadow:0 12px 30px rgba(0,0,0,.6)}
.cab-pop button{padding:7px 12px;border-radius:10px;border:1px solid rgba(246,196,69,.4);background:rgba(0,0,0,.4);color:#ffe9a8;font-weight:800;font-size:13px;cursor:pointer}
.cab-pop button:hover{background:rgba(246,196,69,.25)}
.cab-err{position:absolute;z-index:8;left:50%;top:60px;transform:translateX(-50%);max-width:90vw;padding:8px 14px;border-radius:12px;background:rgba(120,12,30,.95);border:1px solid #ff8da0;color:#fff;font-size:12px;font-weight:700}
.cab-sheet{position:absolute;inset:0;z-index:9;background:rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center;animation:cab-fade .2s ease-out}
.cab-sheet>div{width:min(640px,100%);max-height:82%;overflow:auto;border-radius:22px 22px 0 0;background:#1d0910;border:1px solid rgba(246,196,69,.5);padding:14px;animation:cab-up .3s cubic-bezier(.2,.9,.3,1)}
@keyframes cab-fade{from{opacity:0}to{opacity:1}}
@keyframes cab-up{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
.cab-win{position:absolute;inset:0;z-index:10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:radial-gradient(circle,rgba(40,8,16,.55),rgba(0,0,0,.88));animation:cab-fade .25s ease-out;cursor:pointer;overflow:hidden}
.cab-win b{font-weight:900;font-size:clamp(40px,13vw,104px);letter-spacing:.04em;line-height:1;background:linear-gradient(180deg,#fff7d0,#f6c445 45%,#b8740c);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 22px rgba(214,40,60,.8)) drop-shadow(0 4px 0 #4a2a04);animation:cab-slam .6s cubic-bezier(.2,1.6,.4,1) both}
.cab-win .amt{font-weight:900;font-size:clamp(28px,8vw,60px);color:#fff4c4;text-shadow:0 0 18px #f6c445;font-variant-numeric:tabular-nums}
.cab-win .mx{font-size:14px;letter-spacing:.3em;color:#ffd9de;text-transform:uppercase}
.cab-win .rays{position:absolute;width:160vmax;height:160vmax;left:50%;top:50%;margin:-80vmax 0 0 -80vmax;background:repeating-conic-gradient(from 0deg,rgba(255,214,102,.16) 0 7deg,transparent 7deg 20deg);animation:cab-rot 24s linear infinite;pointer-events:none;mask-image:radial-gradient(circle,#000 0,transparent 60%)}
.cab-coin{position:absolute;top:-40px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff6c9,#f6c445 55%,#a8680c);border:2px solid #6b3f08;animation:cab-fall linear infinite;box-shadow:0 0 10px rgba(255,214,102,.7)}
@keyframes cab-fall{to{transform:translateY(115vh) rotate(720deg)}}
@keyframes cab-slam{from{transform:scale(2.4);opacity:0}to{transform:scale(1);opacity:1}}
@media (max-width:560px){
  .cab-hud{grid-template-columns:1fr 1fr;grid-template-areas:"stat stat" "side spin";row-gap:8px}
  .cab-stat{grid-area:stat;justify-content:space-between}
  .cab-box{flex:1;min-width:0}
  .cab-spinwrap{grid-area:spin;justify-content:flex-end}
  .cab-side{grid-area:side;justify-content:flex-start}
}
@media (prefers-reduced-motion: reduce){.cab-orb,.cab-glass,.cab-dust,.cab-spin,.cab-coin,.cab-win .rays{animation:none!important}}
`;

function CabinetCelebration({ label, payout, multiplier, onClose }: { label: string; payout: number; multiplier: number; onClose: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown(payout);
    } else {
      const start = performance.now();
      let raf = 0;
      const tick = (t: number) => {
        const p = Math.min(1, (t - start) / 2200);
        setShown(payout * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      const done = window.setTimeout(onClose, 4800);
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(done);
      };
    }
    const done = window.setTimeout(onClose, 2500);
    return () => window.clearTimeout(done);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="cab-win" onClick={onClose} role="status">
      <div className="rays" />
      {COINS.map((c, i) => (
        <i key={i} className="cab-coin" style={{ left: `${c.left}%`, width: c.size, height: c.size, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }} />
      ))}
      <b>{label}</b>
      <div className="amt">{formatCryptoAmount(shown, 'USDT')} USDT</div>
      <div className="mx">{multiplier.toFixed(2)}x your bet</div>
    </div>
  );
}

export function SlotCabinet(p: SlotCabinetProps) {
  const { user, walletType, bet, setBet, minBet, maxBet, busy, animating, result } = p;
  const [autoLeft, setAutoLeft] = useState<number | null>(null);
  const [autoMenu, setAutoMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [celebrate, setCelebrate] = useState<{ label: string; payout: number; multiplier: number } | null>(null);
  const seenResult = useRef<CabinetResult | null>(null);

  const steps = useMemo(() => {
    const s = BET_STEPS.filter((v) => v >= minBet && v <= maxBet);
    return s.length ? s : [minBet];
  }, [minBet, maxBet]);
  const idx = Math.max(0, steps.findIndex((v) => v >= bet - 1e-9));
  const balance = balanceOf(user, walletType);
  const canSpin = !busy && bet > 0 && !celebrate;
  const broke = !!user && balance + 1e-9 < bet;

  // Lock page scroll while the cabinet is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Big-win celebration once the round has finished.
  useEffect(() => {
    if (!result || result === seenResult.current) return;
    seenResult.current = result;
    const label = result.payout > 0 ? tierOf(result.multiplier) : null;
    if (label) setCelebrate({ label, payout: result.payout, multiplier: result.multiplier });
  }, [result]);

  // Autoplay: spin again when idle; stop on error, an empty wallet or when the count runs out.
  useEffect(() => {
    if (autoLeft === null) return;
    if (autoLeft <= 0 || p.error || (broke && !busy)) {
      setAutoLeft(null);
      return;
    }
    if (busy || celebrate) return;
    const t = window.setTimeout(() => {
      setAutoLeft((n) => (n === null ? null : n - 1));
      p.onSpin();
    }, p.turbo ? 250 : 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLeft, busy, celebrate, p.error, broke]);

  const spin = () => {
    setAutoMenu(false);
    if (autoLeft !== null) setAutoLeft(null);
    if (animating) p.onSkip();
    else if (canSpin) p.onSpin();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /input|textarea|select/i.test(t.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (celebrate) setCelebrate(null);
        else spin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  const stageStyle = { width: `min(calc(100cqw - 16px), calc((100cqh - ${p.chromeH}px) * ${p.aspect}))` };
  const accent = p.accent ?? 'crimson';

  const node = (
    <div className="cab" data-accent={accent} role="dialog" aria-modal="true" aria-label={`${p.title} slot`}>
      <style>{CSS}</style>
      <BrandIntro variant="cover" src={STUDIO_INTRO_SRC} seenKey={`slot:${p.title}`} label="HourDrop Studio" />
      <div className="cab-bg" aria-hidden="true">
        <div className="cab-orb a" />
        <div className="cab-orb b" />
        <svg className="cab-glass" viewBox="0 0 100 140" fill="none" stroke="#ffd98a" strokeWidth="1.4">
          <path d="M18 6H82M18 134H82M24 6C24 48 46 58 50 70 54 82 76 92 76 134M76 6C76 48 54 58 50 70 46 82 24 92 24 134" />
          <path d="M34 120C40 108 46 104 50 100 54 104 60 108 66 120Z" fill="#ffd98a" />
        </svg>
        {DUST.map((d, i) => (
          <span key={i} className="cab-dust" style={{ left: `${d.left}%`, width: d.size, height: d.size, animationDuration: `${d.dur}s`, animationDelay: `${d.delay}s`, ['--dx' as string]: `${d.drift}px` }} />
        ))}
        <div className="cab-vig" />
      </div>

      <div className="cab-top">
        <button type="button" className="cab-ico" onClick={p.onExit} aria-label="Leave game" title="Leave game">
          <ArrowLeft size={18} />
        </button>
        <div className="cab-title fx-title">
          {p.title}
          <small>RTP {p.rtp}%</small>
        </div>
        <button type="button" className="cab-ico" onClick={() => setSheet(true)} aria-label="Paytable and rules" title="Paytable and rules">
          <Info size={18} />
        </button>
      </div>

      {p.error && <div className="cab-err" role="alert">{p.error}</div>}

      <div className="cab-stagebox">
        <div style={stageStyle}>{p.children}</div>
      </div>

      <div className="cab-hud">
        <div className="cab-stat">
          <button type="button" className="cab-box" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => p.onWalletType(walletType === 'main' ? 'rain' : walletType === 'rain' ? 'bonus' : 'main')} title="Tap to switch wallet">
            <small>Credit · {walletType}</small>
            <strong>{user ? formatCryptoAmount(balance, 'USDT') : '—'}</strong>
          </button>
          <div className="cab-box">
            <small>Bet</small>
            <div className="cab-bet">
              <button type="button" className="cab-step" disabled={busy || idx <= 0} onClick={() => setBet(steps[Math.max(0, idx - 1)])} aria-label="Lower bet">−</button>
              <strong style={{ flex: 1, textAlign: 'center' }}>{bet}</strong>
              <button type="button" className="cab-step" disabled={busy || idx >= steps.length - 1} onClick={() => setBet(steps[Math.min(steps.length - 1, idx + 1)])} aria-label="Raise bet">+</button>
            </div>
          </div>
        </div>

        <div className="cab-spinwrap">
          <button
            type="button"
            className={`cab-spin ${busy ? 'busy' : 'idle'}`}
            onClick={spin}
            disabled={!animating && !canSpin}
            aria-label={animating ? 'Skip animation' : autoLeft !== null ? 'Stop autoplay' : 'Spin'}
            data-auto-bet-play="true"
          >
            {autoLeft !== null && !animating ? (
              <>
                <span style={{ fontSize: 26, fontWeight: 900, lineHeight: 1 }}>{autoLeft}</span>
                <span className="lbl">STOP</span>
              </>
            ) : (
              <svg className="sp" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M38 17A16 16 0 0 0 10 20" />
                <path d="M38 6v11H27" />
                <path d="M10 31a16 16 0 0 0 28 3" />
                <path d="M10 42V31h11" />
              </svg>
            )}
          </button>
        </div>

        <div className="cab-side" style={{ position: 'relative' }}>
          {autoMenu && (
            <div className="cab-pop" role="menu">
              {AUTO_STEPS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setAutoMenu(false);
                    setAutoLeft(n);
                  }}
                >
                  {n}
                </button>
              ))}
              <button type="button" onClick={() => setAutoMenu(false)} aria-label="Close"><X size={14} /></button>
            </div>
          )}
          <button type="button" className="cab-tog" data-on={p.turbo ? 1 : 0} onClick={() => p.setTurbo(!p.turbo)} aria-pressed={p.turbo}>
            <Zap size={16} />
            Turbo
          </button>
          <button type="button" className="cab-tog" data-on={autoLeft !== null ? 1 : 0} onClick={() => (autoLeft !== null ? setAutoLeft(null) : setAutoMenu((v) => !v))} disabled={busy && autoLeft === null}>
            <Repeat size={16} />
            Auto
          </button>
        </div>
      </div>

      {sheet && (
        <div className="cab-sheet" onClick={() => setSheet(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <b style={{ letterSpacing: '.2em', fontSize: 12, color: '#f6d77a' }}>PAYTABLE &amp; RULES</b>
              <button type="button" className="cab-ico" onClick={() => setSheet(false)} aria-label="Close"><X size={16} /></button>
            </div>
            {p.paytable}
          </div>
        </div>
      )}

      {celebrate && <CabinetCelebration {...celebrate} onClose={() => setCelebrate(null)} />}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
