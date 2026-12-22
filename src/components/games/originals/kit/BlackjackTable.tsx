import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { PlayingCardView } from './PlayingCardView';
import type { PlayingCard } from '../../../../utils/extendedGameEngines';
import { gTimeout, gInterval } from '../../../../lib/gameSpeed';

export interface BlackjackRound {
  key: number;
  player: PlayingCard[];
  dealer: PlayingCard[];
  playerTotal: number;
  dealerTotal: number;
  outcome: string;
  won: boolean;
}

const STEP = 470;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Deal order: P, D, P, D(face down), the player's hits, dealer reveal, dealer draws. */
function sequence(p: number, d: number): { who: 'p' | 'd' | 'reveal'; idx: number }[] {
  const seq: { who: 'p' | 'd' | 'reveal'; idx: number }[] = [
    { who: 'p', idx: 0 },
    { who: 'd', idx: 0 },
    { who: 'p', idx: 1 },
    { who: 'd', idx: 1 },
  ];
  for (let i = 2; i < p; i++) seq.push({ who: 'p', idx: i });
  seq.push({ who: 'reveal', idx: 1 });
  for (let i = 2; i < d; i++) seq.push({ who: 'd', idx: i });
  return seq;
}
export function blackjackDurationMs(p: number, d: number): number {
  return reduced() ? 0 : sequence(p, d).length * STEP + 1000;
}

function total(cards: PlayingCard[]): number {
  let t = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 1) {
      aces += 1;
      t += 11;
    } else t += Math.min(10, c.rank);
  }
  while (t > 21 && aces > 0) {
    t -= 10;
    aces -= 1;
  }
  return t;
}

const CSS = `
.bj-table{position:relative;border-radius:24px;padding:16px 12px 14px;background:radial-gradient(120% 100% at 50% 0%,#164a33,#0b2a1d 60%,#07170f);border:1px solid rgba(229,169,60,.38);box-shadow:inset 0 0 60px rgba(0,0,0,.65),0 10px 30px rgba(0,0,0,.4);overflow:hidden}
.bj-table::before{content:"";position:absolute;inset:8px;border-radius:18px;border:1px solid rgba(248,217,139,.2);pointer-events:none}
.bj-arc{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);font:800 10px ui-monospace,monospace;letter-spacing:.3em;color:rgba(248,217,139,.2);white-space:nowrap;pointer-events:none}
.bj-hand{display:flex;flex-direction:column;align-items:center;gap:6px;min-height:150px;justify-content:center}
.bj-cards{display:flex;justify-content:center;min-height:112px}
.bj-cards>*{margin-left:-26px;animation:bj-deal .38s cubic-bezier(.2,.9,.3,1.1) both}
.bj-cards>*:first-child{margin-left:0}
.bj-badge{font:900 12px ui-monospace,monospace;letter-spacing:.08em;padding:2px 10px;border-radius:999px;background:rgba(0,0,0,.55);border:1px solid rgba(248,217,139,.4);color:#F8D98B}
.bj-badge.bust{color:#ff9b8c;border-color:rgba(255,120,100,.6)}
.bj-badge.win{color:#6ff0b4;border-color:rgba(75,227,154,.6)}
.bj-banner{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;padding:8px 22px;border-radius:14px;font:900 22px ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;animation:bj-pop .5s cubic-bezier(.2,.9,.3,1.5) both;text-shadow:0 0 18px currentColor;background:rgba(0,0,0,.7);border:2px solid currentColor}
.bj-table.bj-lose{animation:bj-shake .45s both}
@keyframes bj-deal{from{transform:translate(120px,-90px) rotate(18deg) scale(.7);opacity:0}to{transform:none;opacity:1}}
@keyframes bj-pop{from{transform:translate(-50%,-50%) scale(.4);opacity:0}to{transform:translate(-50%,-50%) scale(1);opacity:1}}
@keyframes bj-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-5px,2px)}50%{transform:translate(5px,-2px)}}
@media (prefers-reduced-motion:reduce){.bj-cards>*,.bj-banner,.bj-table.bj-lose{animation:none!important}}
`;

const LABEL: Record<string, string> = { blackjack: 'Blackjack!', win: 'You win', loss: 'Dealer wins', push: 'Push', bust: 'Bust' };

/** Premium Blackjack table: cards are dealt in real order with a face-down hole card that flips. Visual only. */
export function BlackjackTable({ round }: { round: BlackjackRound | null }) {
  const [step, setStep] = useState(0);
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setStep(0);
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    const seq = sequence(round.player.length, round.dealer.length);
    if (reduced()) {
      setStep(seq.length);
      return;
    }
    setStep(0);
    let i = 0;
    const id = gInterval(() => {
      i += 1;
      setStep(i);
      soundFX.card();
      if (i >= seq.length) {
        window.clearInterval(id);
        gTimeout(() => {
          if (round.won) soundFX.cashOut();
          else if (round.outcome !== 'push') soundFX.bust();
        }, 250);
      }
    }, STEP);
    return () => window.clearInterval(id);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const seq = round ? sequence(round.player.length, round.dealer.length) : [];
  const dealt = seq.slice(0, step);
  const pCount = dealt.filter((s) => s.who === 'p').length;
  const revealed = dealt.some((s) => s.who === 'reveal');
  const dCount = dealt.filter((s) => s.who === 'd').length;
  const pShown = round ? round.player.slice(0, pCount) : [];
  const dShown = round ? round.dealer.slice(0, dCount) : [];
  const done = Boolean(round) && step >= seq.length;
  const pTotal = pShown.length ? total(pShown) : 0;
  const dTotal = dShown.length ? (revealed ? total(dShown) : total(dShown.slice(0, 1))) : 0;
  const outcome = round ? (round.playerTotal > 21 ? 'bust' : round.outcome) : '';

  return (
    <div className={`bj-table ${done && !round!.won && outcome !== 'push' ? 'bj-lose' : ''}`}>
      <style>{CSS}</style>
      <div className="bj-arc">BLACKJACK PAYS · DEALER STANDS ON {round ? '' : 'SET TOTAL'}</div>
      <div className="bj-hand">
        <div className="bj-badge">DEALER{dShown.length ? ` · ${dTotal}${!revealed && dShown.length > 1 ? '+?' : ''}` : ''}</div>
        <div className="bj-cards">
          {dShown.map((c, i) => (
            <PlayingCardView key={`d${i}-${i === 1 && !revealed ? 'h' : 'v'}`} card={c} hidden={i === 1 && !revealed} size="md" />
          ))}
          {!round && <PlayingCardView hidden size="md" />}
        </div>
      </div>
      <div className="bj-hand" style={{ marginTop: 6 }}>
        <div className="bj-cards">
          {pShown.map((c, i) => (
            <PlayingCardView key={`p${i}`} card={c} size="md" winner={done && round!.won} />
          ))}
          {!round && <PlayingCardView hidden size="md" />}
        </div>
        <div className={`bj-badge ${done ? (pTotal > 21 ? 'bust' : round!.won ? 'win' : '') : ''}`}>YOU{pShown.length ? ` · ${pTotal}` : ''}</div>
      </div>
      {done && (
        <div className="bj-banner" style={{ color: round!.won ? '#6ff0b4' : outcome === 'push' ? '#F8D98B' : '#ff7c6c' }}>
          {LABEL[outcome] ?? outcome}
        </div>
      )}
    </div>
  );
}
