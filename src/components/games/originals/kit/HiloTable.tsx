import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { PlayingCardView } from './PlayingCardView';
import { gTimeout } from '../../../../lib/gameSpeed';

interface Props {
  card?: { label: string; rank: number };
  cardKey: string;
  history: { label: string }[];
  live: boolean;
  busy: boolean;
  higherMult: number;
  lowerMult: number;
  lastChoice: string | null;
  lost: boolean;
  onChoice: (c: 'higher' | 'lower' | 'skip') => void;
}

const CSS = `
.hl-table{position:relative;border-radius:22px;padding:18px 14px 14px;background:radial-gradient(120% 100% at 50% 0%,#164a33,#0b2a1d 60%,#07170f);border:1px solid rgba(229,169,60,.35);box-shadow:inset 0 0 50px rgba(0,0,0,.65),0 10px 30px rgba(0,0,0,.4);overflow:hidden}
.hl-table.hl-lose{animation:hl-shake .5s both}
.hl-table::before{content:"";position:absolute;inset:8px;border-radius:16px;border:1px solid rgba(248,217,139,.18);pointer-events:none}
.hl-stage{display:flex;align-items:center;justify-content:center;gap:22px;min-height:190px;position:relative}
.hl-deck{position:relative;width:62px;height:88px;flex:0 0 auto}
.hl-deck i{position:absolute;inset:0;border-radius:8px;background:repeating-linear-gradient(45deg,#7a1f2a 0 6px,#5a1520 6px 12px);border:2px solid #EEF0FA;box-shadow:0 2px 6px rgba(0,0,0,.5)}
.hl-flip{animation:hl-flip .5s cubic-bezier(.2,.8,.3,1.1) both;transform-style:preserve-3d}
.hl-glow{filter:drop-shadow(0 0 16px rgba(248,217,139,.8))}
.hl-bad{filter:drop-shadow(0 0 18px rgba(255,90,70,.9))}
.hl-btn{flex:1;padding:12px 8px;border-radius:14px;font:900 13px ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;border:1px solid rgba(248,217,139,.5);color:#1a1206;background:linear-gradient(180deg,#fff0b8,#e5a93c 55%,#a8701a);box-shadow:0 4px 0 #5a3a08,0 6px 12px rgba(0,0,0,.5),inset 0 1px 0 #fff;transition:transform .1s,filter .15s}
.hl-btn:not(:disabled):hover{filter:brightness(1.1);transform:translateY(-2px)}
.hl-btn:not(:disabled):active{transform:translateY(3px);box-shadow:0 1px 0 #5a3a08}
.hl-btn:disabled{opacity:.45;cursor:default}
.hl-btn.hl-skip{background:linear-gradient(180deg,#4a3826,#2b1f14);color:#e8d9b0;box-shadow:0 4px 0 #0c0805,0 6px 12px rgba(0,0,0,.5);flex:.6}
.hl-btn small{display:block;font-weight:700;font-size:10px;opacity:.75;margin-top:2px}
.hl-hist{display:flex;justify-content:center;margin-top:12px;min-height:46px}
.hl-hist>*{margin-left:-14px;transition:transform .2s}
.hl-hist>*:first-child{margin-left:0}
@keyframes hl-flip{0%{transform:perspective(500px) translateX(-80px) rotateY(-100deg) scale(.7);opacity:0}60%{opacity:1}100%{transform:perspective(500px) translateX(0) rotateY(0) scale(1)}}
@keyframes hl-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.hl-flip,.hl-table.hl-lose{animation:none!important}}
`;

/** Premium Hilo felt table: deck, flipped card, glossy Higher / Lower / Skip buttons and a card trail. Visual only. */
export function HiloTable({ card, cardKey, history, live, busy, higherMult, lowerMult, lastChoice, lost, onChoice }: Props) {
  const prevKey = useRef(cardKey);
  const prevLen = useRef(history.length);
  useEffect(() => {
    if (cardKey !== prevKey.current) {
      soundFX.card();
      if (!lost && history.length > prevLen.current) gTimeout(() => soundFX.safeTile(history.length), 180);
    }
    prevKey.current = cardKey;
    prevLen.current = history.length;
  }, [cardKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const bustedOnce = useRef(false);
  useEffect(() => {
    if (lost && !bustedOnce.current) {
      bustedOnce.current = true;
      soundFX.bust();
    }
    if (!lost) bustedOnce.current = false;
  }, [lost]);

  return (
    <div className={`hl-table ${lost ? 'hl-lose' : ''}`}>
      <style>{CSS}</style>
      <div className="hl-stage">
        <div className="hl-deck" aria-hidden="true">
          <i style={{ transform: 'translate(4px,4px)' }} />
          <i style={{ transform: 'translate(2px,2px)' }} />
          <i />
        </div>
        <div key={cardKey} className={`hl-flip ${lost ? 'hl-bad' : history.length > 0 ? 'hl-glow' : ''}`}>
          {card ? <PlayingCardView card={card as never} size="lg" /> : <div style={{ width: 92, height: 130 }} />}
        </div>
        {history.length > 0 && (
          <div className="absolute right-1 top-1 text-[10px] font-black tracking-widest text-[#F8D98B]">STREAK {history.length}</div>
        )}
      </div>

      {live && card && (
        <div className="flex gap-2.5 mt-3">
          <button type="button" className="hl-btn" disabled={busy} onClick={() => onChoice('higher')} style={lastChoice === 'higher' && busy ? { filter: 'brightness(1.3)' } : undefined}>
            ▲ Higher
            <small>{higherMult.toFixed(2)}x</small>
          </button>
          <button type="button" className="hl-btn hl-skip" disabled={busy} onClick={() => onChoice('skip')}>
            Skip
            <small>free</small>
          </button>
          <button type="button" className="hl-btn" disabled={busy} onClick={() => onChoice('lower')} style={lastChoice === 'lower' && busy ? { filter: 'brightness(1.3)' } : undefined}>
            ▼ Lower
            <small>{lowerMult.toFixed(2)}x</small>
          </button>
        </div>
      )}

      <div className="hl-hist" aria-label="Previous cards">
        {history.slice(-8).map((h, i) => (
          <PlayingCardView key={i} card={h as never} size="sm" />
        ))}
      </div>
    </div>
  );
}
