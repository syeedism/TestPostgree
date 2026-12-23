import type { ReactNode } from 'react';
import './PokerLobbyHeader.css';

export type LobbyTile = 'cash' | 'mtt' | 'tournament' | 'aof' | 'freeroll';

const TILES: { id: LobbyTile; label: string; art: ReactNode }[] = [
  { id: 'cash', label: 'Cash Table', art: (<>
    {[0, 1, 2].map((i) => <g key={i} className="hd-chip" style={{ animationDelay: `${i * 0.2}s` }}>
      <ellipse cx="32" cy={46 - i * 11} rx="18" ry="7" fill={['#ef4444', '#f59e0b', '#22c55e'][i]} stroke="#fff" strokeDasharray="5 5" strokeWidth="2" /></g>)}
  </>) },
  { id: 'mtt', label: 'MTT', art: (<>
    {[[18, 20], [46, 20], [32, 44]].map(([x, y], i) => <g key={i} className="hd-blink" style={{ animationDelay: `${i * 0.35}s` }}>
      <ellipse cx={x} cy={y} rx="13" ry="9" fill="#14532d" stroke="#fbbf24" strokeWidth="2.5" /></g>)}
  </>) },
  { id: 'tournament', label: 'Single Tourney', art: (
    <g className="hd-bob"><path d="M20 12h24v10a12 12 0 0 1-24 0zM28 34h8v10h-8zM20 46h24v6H20z" fill="#fbbf24" />
      <path d="M20 15h-8a10 10 0 0 0 10 12M44 15h8a10 10 0 0 1-10 12" fill="none" stroke="#fbbf24" strokeWidth="3" /></g>
  ) },
  { id: 'aof', label: 'All-In or Fold', art: (<>
    {[-1, 1].map((s) => <g key={s} className={s < 0 ? 'hd-fan-l' : 'hd-fan-r'}>
      <rect x="21" y="12" width="22" height="34" rx="4" fill="#fff" stroke="#ef4444" strokeWidth="2" />
      <text x="32" y="35" textAnchor="middle" fontSize="18" fontWeight="800" fill={s < 0 ? '#111' : '#dc2626'}>A</text></g>)}
  </>) },
  { id: 'freeroll', label: 'Freeroll', art: (
    <g className="hd-bob"><rect x="14" y="28" width="36" height="24" rx="3" fill="#dc2626" /><rect x="11" y="20" width="42" height="10" rx="3" fill="#ef4444" />
      <path d="M29 20h6v32h-6z" fill="#fbbf24" /><path d="M32 20c-14-2-12-16 0-6 12-10 14 4 0 6z" fill="none" stroke="#fbbf24" strokeWidth="3" /></g>
  ) },
];

export function PokerLobbyHeader({ active, counts, onSelect }: {
  active: string;
  counts: Partial<Record<LobbyTile, number>>;
  onSelect: (t: LobbyTile) => void;
}) {
  return (
    <div className="hd-lobby">
      <header className="hd-holo">
        <img src="/icon.svg" alt="" />
        <div><h2>HOURDROP</h2><span>POKER CLUB</span></div>
      </header>
      <nav className="hd-tiles">
        {TILES.map((t) => (
          <button key={t.id} type="button" aria-pressed={active === t.id} onClick={() => onSelect(t.id)}>
            <svg viewBox="0 0 64 64" aria-hidden="true">{t.art}</svg>
            <b>{t.label}</b>
            {counts[t.id] !== undefined && <small>{counts[t.id]} open</small>}
          </button>
        ))}
      </nav>
    </div>
  );
}
