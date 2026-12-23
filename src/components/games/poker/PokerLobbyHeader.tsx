import type { ReactNode } from 'react';
import './PokerLobbyHeader.css';

export type LobbyTile = 'cash' | 'mtt' | 'tournament' | 'aof' | 'freeroll';

// Minimal line icons in the three logo colours.
const TILES: { id: LobbyTile; label: string; art: ReactNode }[] = [
  { id: 'cash', label: 'Cash Table', art: (<>
    <circle cx="32" cy="32" r="21" stroke="#ffc919" />
    <circle cx="32" cy="32" r="21" stroke="#f0262d" strokeDasharray="8 25" />
    <circle cx="32" cy="32" r="9" stroke="#ff6a13" /></>) },
  { id: 'mtt', label: 'MTT', art: (<>
    <rect x="23" y="11" width="18" height="12" rx="6" stroke="#ffc919" />
    <rect x="9" y="41" width="18" height="12" rx="6" stroke="#f0262d" />
    <rect x="37" y="41" width="18" height="12" rx="6" stroke="#ff6a13" />
    <path d="M32 23v9M18 41v-9h28v9" stroke="#ffc919" /></>) },
  { id: 'tournament', label: 'Single Tourney', art: (<>
    <path d="M21 13h22v11a11 11 0 0 1-22 0z" stroke="#ffc919" />
    <path d="M21 17h-8c0 7 4 10 9 11M43 17h8c0 7-4 10-9 11" stroke="#ff6a13" />
    <path d="M32 35v11M22 51h20" stroke="#f0262d" /></>) },
  { id: 'aof', label: 'All-In or Fold', art: (<>
    <rect x="13" y="17" width="23" height="33" rx="4" transform="rotate(-10 24 33)" stroke="#f0262d" />
    <rect x="28" y="14" width="23" height="33" rx="4" transform="rotate(10 40 31)" stroke="#ffc919" />
    <path d="M42 22l-6 10h6l-3 9" stroke="#ff6a13" /></>) },
  { id: 'freeroll', label: 'Freeroll', art: (<>
    <path d="M14 29h36v23H14z" stroke="#ff6a13" />
    <path d="M11 21h42v8H11z" stroke="#ffc919" />
    <path d="M32 21v31M32 21c-13 0-12-14 0 0 12-14 13 0 0 0" stroke="#f0262d" /></>) },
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
            <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{t.art}</svg>
            <b>{t.label}</b>
            {counts[t.id] !== undefined && <small>{counts[t.id]} open</small>}
          </button>
        ))}
      </nav>
    </div>
  );
}
