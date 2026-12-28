/**
 * Ox Originals inside HourDrop's floating game window (ox.html, opened in a same-site iframe).
 *
 * There is no sign-in here: HourDrop's page sends the player's session over postMessage (OX_INIT), and every bet goes
 * to HourDrop's own /api/originals routes, which use the player's USDT Main Wallet and HourDrop's seeds. Messages are
 * only taken from the HourDrop page that holds this window.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { CurrencyCode, GAME_CATEGORIES, GameCategory, ORIGINALS_BY_SLUG, ORIGINALS_CATALOG } from './shared/catalog.ts';
import {
  apiRequest,
  ClientBet,
  ClientSeedInfo,
  ClientWallet,
  formatMoney,
  postToHost,
  setApiBase,
  setAuthToken,
  setBridgeMode,
  setHostOrigin,
} from './lib/api.ts';
import { GameCardArt } from './components/GameCardArt.tsx';
import { GameRouter } from './components/games/GameRouter.tsx';
import { OxLogo } from './components/games/GameFrame.tsx';

const fromHost = (ev: MessageEvent) =>
  ev.origin === window.location.origin && ev.source === window.parent && ev.data?.source === 'ox-host';

export default function App() {
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [category, setCategory] = useState<GameCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [wallet, setWallet] = useState<ClientWallet | null>(null);
  const [, setSeeds] = useState<ClientSeedInfo | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [instantMode, setInstantMode] = useState(false);

  const loadHostState = useCallback(async () => {
    try {
      const res = await apiRequest<{ wallet?: ClientWallet; seeds?: ClientSeedInfo | null }>('/state');
      if (res.wallet) setWallet(res.wallet);
      if (res.seeds) setSeeds(res.seeds);
      setSignedIn(true);
    } catch {
      setSignedIn(false);
    }
  }, []);

  // Boot: talk only to this site's own API and to the HourDrop page around this window
  useEffect(() => {
    setHostOrigin(window.location.origin);
    setApiBase('/api/originals');
    setBridgeMode('local');
    const gameParam = new URLSearchParams(window.location.search).get('game');
    if (gameParam && ORIGINALS_BY_SLUG[gameParam]) setActiveSlug(gameParam);
    postToHost('OX_READY', { games: ORIGINALS_CATALOG.length });
  }, []);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (!fromHost(ev)) return;
      const data = ev.data;
      if (data.type === 'OX_INIT') {
        const token = typeof data.token === 'string' && data.token ? data.token : null;
        setAuthToken(token);
        if (token || data.signedIn === true) void loadHostState();
        else {
          setSignedIn(false);
          setWallet(null);
        }
        if (typeof data.game === 'string' && ORIGINALS_BY_SLUG[data.game]) setActiveSlug(data.game);
        return;
      }
      if (data.type === 'OX_OPEN_GAME') {
        if (!data.slug) setActiveSlug(null);
        else if (ORIGINALS_BY_SLUG[data.slug]) setActiveSlug(data.slug);
        return;
      }
      if (data.type === 'OX_SET_BALANCE' && typeof data.balance === 'number') {
        setWallet((prev) => (prev ? { ...prev, balances: { ...prev.balances, [prev.activeCurrency]: data.balance } } : prev));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [loadHostState]);

  const openGame = (slug: string | null) => {
    setActiveSlug(slug);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    postToHost('OX_NAVIGATE', { slug });
  };

  const handleBetSettled = (bet: ClientBet, nextWallet: ClientWallet) => {
    setWallet(nextWallet);
    postToHost('OX_BET_SETTLED', { betId: bet.id, game: bet.game });
    postToHost('OX_BALANCE_UPDATED', { balance: nextWallet.balances[nextWallet.activeCurrency] });
  };

  const handleWalletUpdated = (w: ClientWallet) => {
    setWallet(w);
    postToHost('OX_BALANCE_UPDATED', { balance: w.balances[w.activeCurrency] });
  };

  const activeCurrency: CurrencyCode = wallet?.activeCurrency ?? 'USDT';
  const activeBalance = wallet?.balances[activeCurrency] ?? 0;
  const activeGameMeta = activeSlug ? ORIGINALS_BY_SLUG[activeSlug] ?? null : null;

  const visibleGames = ORIGINALS_CATALOG.filter((g) => {
    const matchCat = category === 'all' || g.category === category;
    const q = searchText.trim().toLowerCase();
    const matchQ = !q || g.name.toLowerCase().includes(q) || g.slug.toLowerCase().includes(q) || g.tag.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return (
    <div className="min-h-screen bg-[#0c0e12] text-white flex flex-col">
      <header className="sticky top-0 z-30 h-11 px-2.5 sm:px-4 bg-[#101319]/95 backdrop-blur border-b border-[#1d222c] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {activeGameMeta ? (
            <>
              <button
                type="button"
                onClick={() => openGame(null)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1a1f28] hover:bg-[#242b38] text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Games
              </button>
              <span className="text-xs sm:text-sm font-bold text-white truncate">{activeGameMeta.name}</span>
            </>
          ) : (
            <button type="button" onClick={() => openGame(null)} className="flex items-center gap-2 cursor-pointer" aria-label="Ox games">
              <OxLogo />
              <span className="text-[11px] font-semibold text-[#7b8496]">{ORIGINALS_CATALOG.length} games</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {signedIn && wallet ? (
            <button
              type="button"
              onClick={() => postToHost('OX_REQUEST_WALLET', {})}
              className="px-2.5 py-1 rounded-lg bg-[#171b24] border border-[#242a35] text-xs font-mono-num font-bold text-white flex items-center gap-1.5 cursor-pointer"
              title="Your HourDrop Main Wallet (USDT). Tap to deposit."
            >
              <span className="w-2 h-2 rounded-full bg-[#10d473]" />
              {formatMoney(activeBalance, activeCurrency)}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => postToHost('OX_REQUEST_SIGN_IN', {})}
              className="px-2.5 py-1 rounded-lg bg-[#f7c948] text-[#0c0e11] text-xs font-bold cursor-pointer"
            >
              Sign in to play
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 px-2 sm:px-4 py-2.5 sm:py-4 w-full max-w-[1220px] mx-auto space-y-3">
        {activeGameMeta ? (
          <GameRouter
            meta={activeGameMeta}
            signedIn={signedIn}
            wallet={wallet}
            currency={activeCurrency}
            instantMode={instantMode}
            onRequireAuth={() => postToHost('OX_REQUEST_SIGN_IN', {})}
            onBetSettled={handleBetSettled}
            onWalletUpdated={handleWalletUpdated}
            onOpenFairness={(bet) => postToHost('OX_REQUEST_FAIRNESS', { betId: bet?.id ?? null })}
            onBack={() => openGame(null)}
            onOpenMount={() => undefined}
            onToggleInstant={() => setInstantMode((v) => !v)}
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-2 px-3 h-9 rounded-xl bg-[#13161d] border border-[#1f242e] focus-within:border-[#343c4d] flex-1">
                <Search className="w-3.5 h-3.5 text-[#7b8496] shrink-0" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={`Search ${ORIGINALS_CATALOG.length} games...`}
                  aria-label="Search games"
                  className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder-[#6f7889] outline-none"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#13161d] border border-[#1f242e] rounded-xl overflow-x-auto no-scrollbar">
                {GAME_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      category === cat.id ? 'bg-[#252b38] text-white' : 'text-[#8b95a7] hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {visibleGames.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#7b8496] rounded-2xl border border-[#1d222c] bg-[#111318]">
                No games matched &ldquo;{searchText}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 sm:gap-3">
                {visibleGames.map((game) => (
                  <button
                    key={game.slug}
                    type="button"
                    onClick={() => openGame(game.slug)}
                    className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f7c948] rounded-xl transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
                    aria-label={`Play ${game.name}`}
                  >
                    <GameCardArt game={game} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
