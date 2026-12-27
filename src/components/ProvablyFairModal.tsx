import { useState, useEffect } from 'react';
import { gameDisplayName } from '../lib/betDisplay';
import { CheckCircle2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { verifyBetInBrowser } from '../lib/fairness';
import type { BetRecord, ClientUser, GameType, LegacyGameType } from '../types';
import { ALL_KIT_LABELS } from '../lib/originalsSingleShot';
import { BetLookup, type LookedUpBet } from './BetLookup';

interface ProvablyFairModalProps {
  open: boolean;
  onClose: () => void;
  user: ClientUser | null;
  onUserUpdate: (u: ClientUser) => void;
  inspectBet: BetRecord | null;
  onBetsUpdate?: (bets: BetRecord[]) => void;
  /** A bet id to look up as soon as the modal opens (from a link or a bet id click). */
  lookupId?: string | null;
}

export function ProvablyFairModal({
  open,
  onClose,
  user,
  onUserUpdate,
  inspectBet,
  onBetsUpdate,
  lookupId,
}: ProvablyFairModalProps) {
  // The bet shown above the verifier: the player's own bet, or one found by bet id.
  const [inspected, setInspected] = useState<{
    id: string;
    game: GameType | LegacyGameType;
    summary: string;
    serverSeedRevealed?: string | null;
    own: boolean;
  } | null>(null);
  const [clientSeedInput, setClientSeedInput] = useState('');
  const [seedMessage, setSeedMessage] = useState('');
  const [seedError, setSeedError] = useState('');
  const [rotating, setRotating] = useState(false);

  // Verifier fields
  const [vGame, setVGame] = useState<GameType | LegacyGameType>('originals_dice');
  const [vServerSeed, setVServerSeed] = useState('');
  const [vServerHash, setVServerHash] = useState('');
  const [vClientSeed, setVClientSeed] = useState('');
  const [vNonce, setVNonce] = useState('0');
  const [vHouseEdge, setVHouseEdge] = useState('1');
  const [verifyOutput, setVerifyOutput] = useState<{
    hashMatches: boolean;
    computedHash: string;
    computedOutcome: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setClientSeedInput(user.fairness.clientSeed);
    }
  }, [user?.fairness.clientSeed]);

  const loadLookedUpBet = (bet: LookedUpBet) => {
    setVGame(bet.game as GameType | LegacyGameType);
    setVServerHash(bet.serverSeedHash);
    setVServerSeed(bet.serverSeedRevealed || '');
    setVClientSeed(bet.clientSeed);
    setVNonce(String(bet.nonce));
    setVHouseEdge(String(typeof bet.gameData.houseEdge === 'number' ? bet.gameData.houseEdge : 1));
    setVerifyOutput(null);
    setInspected({
      id: bet.id,
      game: bet.game as GameType | LegacyGameType,
      summary: bet.summary,
      serverSeedRevealed: bet.serverSeedRevealed,
      own: Boolean(user && bet.placedBy === user.username),
    });
  };

  useEffect(() => {
    setInspected(
      inspectBet
        ? { id: inspectBet.id, game: inspectBet.game, summary: inspectBet.summary, serverSeedRevealed: inspectBet.serverSeedRevealed, own: true }
        : null
    );
    if (inspectBet) {
      setVGame(inspectBet.game);
      setVServerHash(inspectBet.serverSeedHash);
      setVServerSeed(inspectBet.serverSeedRevealed || '');
      setVClientSeed(inspectBet.clientSeed);
      setVNonce(String(inspectBet.nonce));
      if (typeof inspectBet.gameData.houseEdge === 'number') {
        setVHouseEdge(String(inspectBet.gameData.houseEdge));
      } else {
        setVHouseEdge('1');
      }
      setVerifyOutput(null);
    }
  }, [inspectBet]);

  if (!open) return null;

  const handleUpdateClientSeed = async () => {
    setSeedError('');
    setSeedMessage('');
    try {
      const res = await apiRequest<{ user: ClientUser }>('/api/fairness/client-seed', {
        method: 'POST',
        body: JSON.stringify({ clientSeed: clientSeedInput }),
      });
      onUserUpdate(res.user);
      setSeedMessage('Client seed updated.');
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Failed to update client seed.');
    }
  };

  const handleRotateServerSeed = async () => {
    setSeedError('');
    setSeedMessage('');
    setRotating(true);
    try {
      const res = await apiRequest<{
        revealedServerSeed: string;
        revealedServerSeedHash: string;
        user: ClientUser;
        recentBets: BetRecord[];
      }>('/api/fairness/rotate', { method: 'POST' });
      onUserUpdate(res.user);
      if (onBetsUpdate && res.recentBets) {
        onBetsUpdate(res.recentBets);
      }
      setSeedMessage(`Rotated! Revealed previous server seed: ${res.revealedServerSeed.slice(0, 16)}...`);
      if (vServerHash === res.revealedServerSeedHash) {
        setVServerSeed(res.revealedServerSeed);
      }
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Failed to rotate server seed.');
    } finally {
      setRotating(false);
    }
  };

  const handleRunVerify = async () => {
    if (!vServerSeed.trim() || !vServerHash.trim()) return;
    const result = await verifyBetInBrowser({
      game: vGame,
      serverSeed: vServerSeed.trim(),
      serverSeedHash: vServerHash.trim(),
      clientSeed: vClientSeed.trim(),
      nonce: Number(vNonce) || 0,
      houseEdge: Number(vHouseEdge) || 1,
    });
    setVerifyOutput(result);
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/75 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl shadow-2xl overflow-hidden my-auto">
        <div className="h-[2.5px] valence-tricolor-bar" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-[var(--hd-line)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-white">Provably Fair Verification</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-white/[0.06]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 max-h-[80vh] overflow-y-auto">
          <BetLookup initialId={lookupId} onOpenInVerifier={loadLookedUpBet} />

          {user && (
            <div className="space-y-3 bg-stone-50 dark:bg-night-950 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active Seed Pair</h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Nonce: {user.fairness.nonce}
                </span>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Active Server Seed Hash (SHA-256 Pre-Committed)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={user.fairness.serverSeedHash}
                    className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300"
                  />
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={handleRotateServerSeed}
                    className="px-3 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Rotate & Reveal
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Client Seed</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={clientSeedInput}
                    onChange={(e) => setClientSeedInput(e.target.value)}
                    className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleUpdateClientSeed}
                    className="px-3 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-night-850 dark:hover:bg-night-800 border border-stone-300 dark:border-[var(--hd-line)] text-xs font-medium text-stone-800 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Save Seed
                  </button>
                </div>
              </div>

              {seedMessage && <p className="text-xs text-blue-600 dark:text-blue-400">{seedMessage}</p>}
              {seedError && <p className="text-xs text-red-600 dark:text-red-400">{seedError}</p>}

              {user.fairness.history.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">Revealed Previous Seeds</p>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {user.fairness.history.slice(0, 5).map((h) => (
                      <div
                        key={h.serverSeedHash}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono bg-white dark:bg-night-900 px-2.5 py-1.5 rounded border border-stone-200 dark:border-[var(--hd-line)]"
                      >
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          Seed: {h.serverSeed.slice(0, 18)}...
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setVServerSeed(h.serverSeed);
                            setVServerHash(h.serverSeedHash);
                            setVClientSeed(h.clientSeed);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Load in Verifier
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3 bg-stone-50 dark:bg-night-950 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">In-Browser Outcome Verifier</h3>
            {inspected && (
              <div className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-lg px-3 py-2">
                Inspecting <span className="font-semibold capitalize text-slate-900 dark:text-white">{gameDisplayName(inspected.game)}</span> bet{' '}
                <span className="font-mono text-slate-500 dark:text-slate-400">#{inspected.id}</span> — {inspected.summary}
                {!inspected.serverSeedRevealed && (
                  <span className="block text-[11px] text-yellow-700 dark:text-yellow-400 mt-1">
                    {inspected.own
                      ? 'Rotate your active server seed above to reveal the unhashed server seed for this round.'
                      : 'The server seed for this round is not revealed yet. It shows once the player rotates their seed.'}
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Game</label>
                <select
                  value={vGame}
                  onChange={(e) => setVGame(e.target.value as GameType)}
                  className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="originals_dice">Dice</option>
                  {Object.entries(ALL_KIT_LABELS)
                    .filter(([id]) => id !== 'originals_dice')
                    .map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  <option value="ludo">PvP Ludo</option>
                  <option value="poker">PvP Poker</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Nonce</label>
                <input
                  type="number"
                  value={vNonce}
                  onChange={(e) => setVNonce(e.target.value)}
                  className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>






            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Revealed Server Seed</label>
              <input
                type="text"
                value={vServerSeed}
                onChange={(e) => setVServerSeed(e.target.value)}
                placeholder="Paste revealed hex server seed"
                className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Committed Server Seed Hash</label>
              <input
                type="text"
                value={vServerHash}
                onChange={(e) => setVServerHash(e.target.value)}
                placeholder="SHA-256 hash"
                className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Client Seed</label>
              <input
                type="text"
                value={vClientSeed}
                onChange={(e) => setVClientSeed(e.target.value)}
                className="w-full bg-white dark:bg-night-900 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleRunVerify}
              disabled={!vServerSeed.trim() || !vServerHash.trim()}
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 hover:brightness-105 text-stone-950 font-bold text-xs transition-all disabled:opacity-40 cursor-pointer"
            >
              Verify HMAC-SHA256 Outcome
            </button>

            {verifyOutput && (
              <div className="p-3 rounded-lg bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] space-y-1.5 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      verifyOutput.hashMatches
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  />
                  <span
                    className={
                      verifyOutput.hashMatches
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400'
                    }
                  >
                    {verifyOutput.hashMatches
                      ? 'SHA-256(serverSeed) matches committed hash'
                      : 'Hash mismatch — check server seed'}
                  </span>
                </div>
                <div className="text-slate-700 dark:text-slate-200 break-all">{verifyOutput.computedOutcome}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
