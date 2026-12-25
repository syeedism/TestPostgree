import { ModalPortal } from '../../ModalPortal';
import { Download, Lock, Plus, Search, Trophy, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../../lib/api';
import type {
  ClientUser,
  PokerMttDetail,
  PokerTableDetail,
  PokerTableKind,
  PokerTableSummary,
} from '../../../types';
import { PokerCreateModal } from './PokerCreateModal';
import { PokerTableView } from './PokerTableView';
import { PokerMttPanel } from './PokerMttPanel';
import { PokerLobbyHeader } from './PokerLobbyHeader';
import { PokerLobbyList } from './PokerLobbyList';
import { UpcomingTournaments } from '../../UpcomingTournaments';

interface PokerGameProps {
  user: ClientUser | null;
  pokerRefreshTick?: number;
  initialJoinCode?: string | null;
  onUserUpdate: (u: ClientUser) => void;
  onRequireAuth: () => void;
}

type LobbyTab = 'all' | 'cash' | 'aof' | 'tournament' | 'mtt' | 'promo' | 'freeroll';

export function PokerGame({
  user,
  pokerRefreshTick = 0,
  initialJoinCode = null,
  onUserUpdate,
  onRequireAuth,
}: PokerGameProps) {
  const [tables, setTables] = useState<PokerTableSummary[]>([]);
  const [activeTable, setActiveTable] = useState<PokerTableDetail | null>(null);
  // A tournament to open: from an invite link (?mtt=CODE) or from the home page list (sessionStorage / event).
  const [mttInviteCode, setMttInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const c = new URLSearchParams(window.location.search).get('mtt');
    if (c && c.trim()) return c.trim();
    try {
      const v = sessionStorage.getItem('hd-open-mtt');
      if (v && v !== '*') { sessionStorage.removeItem('hd-open-mtt'); return v; }
    } catch { /* ignore */ }
    return null;
  });
  const [openMttTab] = useState(() => {
    try { return sessionStorage.getItem('hd-open-mtt') === '*'; } catch { return false; }
  });
  const [activeTab, setActiveTab] = useState<LobbyTab>(mttInviteCode || openMttTab ? 'mtt' : 'all');
  const [listOpen, setListOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [createKind, setCreateKind] = useState<PokerTableKind | null>(null);

  const [buyInTarget, setBuyInTarget] = useState<PokerTableSummary | null>(null);
  const [buyInAmount, setBuyInAmount] = useState(20);
  const [passcodeTarget, setPasscodeTarget] = useState<PokerTableSummary | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    try { if (sessionStorage.getItem('hd-open-mtt') === '*') sessionStorage.removeItem('hd-open-mtt'); } catch { /* ignore */ }
    const onOpen = (e: Event) => {
      const code = String((e as CustomEvent).detail ?? '').trim();
      if (!code) return;
      try { sessionStorage.removeItem('hd-open-mtt'); } catch { /* ignore */ }
      setActiveTable(null);
      setActiveTab('mtt');
      setListOpen(true);
      setMttInviteCode(code);
    };
    window.addEventListener('hourdrop:open-mtt', onOpen);
    return () => window.removeEventListener('hourdrop:open-mtt', onOpen);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  const fetchTables = useCallback(async () => {
    try {
      const data = await apiRequest<{ tables: PokerTableSummary[] }>('/api/poker/tables');
      setTables(data.tables ?? []);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const enterTableByIdOrCode = useCallback(
    async (idOrCode: string) => {
      try {
        const data = await apiRequest<{ table: PokerTableDetail }>(
          `/api/poker/tables/${encodeURIComponent(idOrCode)}`
        );
        setActiveTable(data.table);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Poker room not found.');
      }
    },
    [notify]
  );

  useEffect(() => {
    void fetchTables();
  }, [fetchTables, pokerRefreshTick]);

  useEffect(() => {
    if (!activeTable?.id) return;
    void enterTableByIdOrCode(activeTable.id);
  }, [pokerRefreshTick, activeTable?.id, enterTableByIdOrCode]);

  // Fallback polling while seated/viewing an active poker table
  useEffect(() => {
    if (!activeTable?.id) return;
    const id = window.setInterval(() => {
      void enterTableByIdOrCode(activeTable.id);
    }, 2200);
    return () => window.clearInterval(id);
  }, [activeTable?.id, enterTableByIdOrCode]);

  useEffect(() => {
    if (!initialJoinCode) return;
    // A ?poker=CODE link may be a table or a multi-table tournament: try the table, then the tournament.
    void (async () => {
      try {
        const data = await apiRequest<{ table: PokerTableDetail }>(`/api/poker/tables/${encodeURIComponent(initialJoinCode)}`);
        setActiveTable(data.table);
      } catch {
        try {
          await apiRequest(`/api/poker/mtt/${encodeURIComponent(initialJoinCode)}`);
          setActiveTab('mtt');
          setMttInviteCode(initialJoinCode);
        } catch {
          notify('Poker room or tournament not found.');
        }
      }
    })();
  }, [initialJoinCode, notify]);

  // In a multi-table tournament the server moves players between tables and breaks tables:
  // keep the view on the table the player is actually seated at.
  const activeMttId = activeTable?.mttId ?? null;
  useEffect(() => {
    if (!activeMttId || !user) return;
    let stop = false;
    const tick = async () => {
      try {
        const d = await apiRequest<{ tournament: PokerMttDetail }>(`/api/poker/mtt/${encodeURIComponent(activeMttId)}`);
        if (stop) return;
        const t = d.tournament;
        if (t.myTableId && activeTable && t.myTableId !== activeTable.id) {
          notify(`You were moved to Table ${t.tables.find((x) => x.id === t.myTableId)?.tableNo ?? ''}.`);
          void enterTableByIdOrCode(t.myTableId);
        }
      } catch { /* ignore */ }
    };
    const id = window.setInterval(() => void tick(), 2500);
    return () => { stop = true; window.clearInterval(id); };
  }, [activeMttId, activeTable?.id, user?.id, enterTableByIdOrCode, notify]);

  const filteredTables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tables.filter((t) => {
      if (activeTab === 'cash' && t.kind !== 'cash') return false;
      if (activeTab === 'aof' && t.variant !== 'all_in_fold') return false;
      if (activeTab === 'tournament' && t.kind !== 'tournament') return false;
      if (activeTab === 'mtt') return false;
      if (activeTab === 'freeroll' && !(t.kind === 'tournament' && t.tournamentBuyIn === 0)) return false;
      if (activeTab === 'promo' && !t.isPromotional && !t.isOfficial) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.shareCode.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tables, activeTab, searchQuery]);

  const handleCopyShareLink = (table: PokerTableSummary) => {
    const url = `${window.location.origin}/?poker=${encodeURIComponent(table.shareCode)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => notify(`Poker invite link copied (Code: ${table.shareCode}).`),
        () => notify(`Share code: ${table.shareCode}`)
      );
    } else {
      notify(`Share URL: ${url}`);
    }
  };

  const handleQuickJoin = async (table: PokerTableSummary) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (table.kind === 'cash') {
      const bal = user.balances.USDT || 0;
      setBuyInTarget(table);
      setBuyInAmount(
        Math.min(table.maxBuyIn, Math.max(table.minBuyIn, Math.min(bal, table.minBuyIn * 2)))
      );
      setJoinError(null);
      return;
    }
    if (table.status === 'open' && table.isPasscodeProtected) {
      setPasscodeTarget(table);
      setPasscodeInput('');
      setJoinError(null);
      return;
    }
    setJoining(true);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not join tournament.');
      void enterTableByIdOrCode(table.id);
    } finally {
      setJoining(false);
    }
  };

  const handleConfirmCashBuyIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!buyInTarget || !user) return;
    setJoining(true);
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${buyInTarget.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ buyInAmount }),
      });
      setBuyInTarget(null);
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Buy-in failed.');
    } finally {
      setJoining(false);
    }
  };

  const handleConfirmPasscodeJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcodeTarget || !user) return;
    if (!passcodeInput.trim()) {
      setJoinError('Enter the tournament passcode.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${passcodeTarget.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      setPasscodeTarget(null);
      setPasscodeInput('');
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-5">
      <PokerLobbyHeader
        active={listOpen ? activeTab : ''}
        counts={{
          cash: tables.filter((t) => t.kind === 'cash').length,
          tournament: tables.filter((t) => t.kind === 'tournament').length,
          aof: tables.filter((t) => t.variant === 'all_in_fold').length,
          freeroll: tables.filter((t) => t.kind === 'tournament' && t.tournamentBuyIn === 0).length,
        }}
        onSelect={(tab) => {
          // Tapping the open tile closes its list; any other tile opens its own.
          setListOpen(tab === activeTab ? !listOpen : true);
          setActiveTab(tab);
        }}
      />

      <section className="rounded-xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-stone-950 dark:text-white tracking-tight">
            Hourdrop P2P Poker Club
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
            Join USDT cash rings, All-In or Fold turbo tables, admin buy-in tournaments, or host passcode-protected freerolls funded from your Main Wallet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!user) onRequireAuth();
              else setCreateKind('tournament');
            }}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Trophy className="w-4 h-4" />
            <span>Create Tournament / Freeroll</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) onRequireAuth();
              else setCreateKind('cash');
            }}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-950 text-stone-800 dark:text-slate-200 hover:bg-stone-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Open Cash Table</span>
          </button>
          {typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent) && !/HourDropApp/i.test(navigator.userAgent) && (
            <a
              href="/downloads/hourdrop-poker.apk"
              download
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Get the Android app</span>
            </a>
          )}
        </div>
      </section>

      {activeTab === 'all' && (
        <section className="rounded-xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 p-3 sm:p-4">
          <UpcomingTournaments
            limit={5}
            onOpen={(code) => { setMttInviteCode(code); setActiveTab('mtt'); }}
            onSeeAll={() => setActiveTab('mtt')}
          />
        </section>
      )}

      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-lg">
          {(
            [
              { id: 'all', label: 'All Rooms' },
              { id: 'promo', label: 'Official & Promo' },
            ] as { id: LobbyTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id); setListOpen(true); }}
              className={`px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-stone-900 dark:bg-slate-800 text-amber-400'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tables or share codes..."
            className="w-full rounded-lg border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-stone-950 dark:text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
      </section>

      <div className="hd-fold" data-open={listOpen}>
      <div>
      {activeTab === 'mtt' ? (
        <PokerMttPanel
          user={user}
          pokerRefreshTick={pokerRefreshTick}
          onUserUpdate={onUserUpdate}
          onRequireAuth={onRequireAuth}
          onNotify={notify}
          onOpenTable={(id) => void enterTableByIdOrCode(id)}
          initialMttId={mttInviteCode}
        />
      ) : filteredTables.length === 0 ? (
        <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-night-900 py-12 px-6 text-center">
          <p className="text-sm font-medium text-stone-800 dark:text-slate-200">No poker tables match this filter.</p>
        </section>
      ) : (
        <PokerLobbyList
          key={activeTab}
          tables={filteredTables}
          joining={joining}
          onCopy={handleCopyShareLink}
          onWatch={(t) => void enterTableByIdOrCode(t.id)}
          onJoin={(t) => void handleQuickJoin(t)}
        />
      )}
      </div>
      </div>

      {activeTable && (
        <PokerTableView
          table={activeTable}
          user={user}
          onBackToLobby={() => { if (activeTable.mttId) setActiveTab('mtt'); setActiveTable(null); }}
          onCopyShareLink={() => handleCopyShareLink(activeTable)}
          onTableMutated={(updatedTable, updatedTables, updatedUser) => {
            setActiveTable(updatedTable);
            if (updatedTables) setTables(updatedTables);
            if (updatedUser) onUserUpdate(updatedUser);
          }}
          onRequireAuth={onRequireAuth}
          onNotify={notify}
        />
      )}

      <PokerCreateModal
        open={createKind !== null}
        defaultKind={createKind ?? 'tournament'}
        user={user}
        onClose={() => setCreateKind(null)}
        onCreated={(createdTable, updatedTables, updatedUser) => {
          setTables(updatedTables);
          setActiveTable(createdTable);
          if (updatedUser) onUserUpdate(updatedUser);
          if (createdTable.kind === 'tournament') handleCopyShareLink(createdTable);
        }}
      />

      {buyInTarget && user && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-md rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-white">Buy In — {buyInTarget.name}</h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  Main Wallet: ${(user.balances.USDT || 0).toFixed(2)} USDT
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuyInTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCashBuyIn} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-lobby-buyin" className="block text-xs text-slate-300 mb-1.5">
                  Buy-In Amount (${buyInTarget.minBuyIn.toFixed(2)} – ${buyInTarget.maxBuyIn.toFixed(2)} USDT)
                </label>
                <input
                  id="pkr-lobby-buyin"
                  type="number"
                  step="0.5"
                  min={buyInTarget.minBuyIn}
                  max={buyInTarget.maxBuyIn}
                  value={buyInAmount}
                  onChange={(e) => setBuyInAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBuyInTarget(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  {joining ? 'Joining...' : 'Sit & Play'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {passcodeTarget && user && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-white flex items-center gap-2 truncate">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{passcodeTarget.name}</span>
                </h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  Buy-In: {passcodeTarget.tournamentBuyIn === 0 ? 'Free' : `$${passcodeTarget.tournamentBuyIn.toFixed(2)} USDT`} · Pool ${passcodeTarget.prizePool.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasscodeTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPasscodeJoin} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-lobby-passcode" className="block text-xs text-slate-300 mb-1.5">
                  Enter Tournament Passcode
                </label>
                <input
                  id="pkr-lobby-passcode"
                  type="password"
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Passcode set by tournament host"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasscodeTarget(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  {joining ? 'Joining...' : 'Unlock & Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
