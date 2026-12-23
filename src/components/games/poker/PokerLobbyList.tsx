import { Copy, Lock } from 'lucide-react';
import { placeLabel } from '../../../lib/pokerPayouts';
import type { PokerTableSummary } from '../../../types';
import { PokerStartTime } from './PokerStartTime';
import { PokerTerms } from './PokerTerms';
import './PokerLobbyList.css';

// One colour per game type.
const kindOf = (t: PokerTableSummary) =>
  t.variant === 'all_in_fold' ? { id: 'aof', label: 'All-In or Fold' }
  : t.kind === 'cash' ? { id: 'cash', label: 'Cash' }
  : t.tournamentBuyIn === 0 ? { id: 'free', label: 'Freeroll' }
  : { id: 'sng', label: 'Tourney' };

export function PokerLobbyList({ tables, joining, onCopy, onWatch, onJoin }: {
  tables: PokerTableSummary[];
  joining: boolean;
  onCopy: (t: PokerTableSummary) => void;
  onWatch: (t: PokerTableSummary) => void;
  onJoin: (t: PokerTableSummary) => void;
}) {
  return (
    <div className="hd-chart" role="table" aria-label="Poker games">
      <div className="hd-row hd-head" role="row">
        {['Game', 'Stakes', 'Players', ''].map((h, i) => <span key={i} role="columnheader">{h}</span>)}
      </div>
      {tables.map((t, i) => {
        const kind = kindOf(t);
        const cash = t.kind === 'cash';
        return (
          <div key={t.id} className={`hd-row hd-${kind.id}`} role="row" style={{ animationDelay: `${i * 60}ms` }}>
            <span role="cell">
              <b>{t.name}{t.isPasscodeProtected && <Lock aria-label="Passcode" />}</b>
              <small>
                <em>{kind.label}</em>
                {t.isOfficial && ' · Official'}{t.isPromotional && ' · Promo'}
                <button type="button" onClick={() => onCopy(t)} title="Copy share link">{t.shareCode} <Copy aria-hidden="true" /></button>
              </small>
            </span>
            <span role="cell">
              <b>{cash ? `$${t.smallBlind.toFixed(2)} / $${t.bigBlind.toFixed(2)}`
                : t.tournamentBuyIn === 0 ? 'Free' : `$${t.tournamentBuyIn.toFixed(2)}`}</b>
              <small>{cash ? `Buy $${t.minBuyIn.toFixed(0)}–$${t.maxBuyIn.toFixed(0)}` : `Pool $${t.prizePool.toFixed(2)}`}</small>
            </span>
            <span role="cell">
              <b>{t.seatedCount}/{t.maxSeats}</b>
              <i className="hd-seats"><i style={{ width: `${Math.min(100, (t.seatedCount / t.maxSeats) * 100)}%` }} /></i>
            </span>
            <span role="cell" className="hd-actions">
              <button type="button" className="hd-join" disabled={joining} onClick={() => onJoin(t)}>
                {cash ? 'Buy In' : t.status === 'open' ? 'Register' : 'View'}
              </button>
              <button type="button" onClick={() => onWatch(t)}>Watch</button>
            </span>
            {(!cash || t.promoNote) && (
              <div className="hd-more" role="cell">
                {!cash && t.status === 'open' && t.startsAt && <p><PokerStartTime startsAt={t.startsAt} /></p>}
                {!cash && <p>Starting chips {t.startingStack.toLocaleString()}
                  {t.payoutSplits?.length ? ` · Pays ${t.payoutSplits.map((v, n) => `${placeLabel(n + 1)} ${v}%`).join(' · ')}` : ''}</p>}
                {t.promoNote && <p>{t.promoNote}</p>}
                {!cash && <PokerTerms t={t} />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
