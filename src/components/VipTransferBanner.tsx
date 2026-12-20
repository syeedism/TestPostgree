import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Crown, ImagePlus, Loader2, Lock, ShieldCheck, Sparkles, X, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface Tier {
  tier: 1 | 2 | 3;
  wagerUsd: number;
  rewardUsd: number;
}

interface PlayerRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  platformName: string | null;
  platformUsername: string | null;
  claimedWagerUsd: number | null;
  tier: 1 | 2 | 3 | null;
  submittedAt: number | null;
  adminNote: string | null;
}

interface TransferStatus {
  minDepositUsd: number;
  totalDepositedUsd: number;
  eligible: boolean;
  canSubmit: boolean;
  hasPending: boolean;
  hasApproved: boolean;
  tiers: Tier[];
  challenge: { multiplier: number; issuedAt: number; expiresAt: number } | null;
  requests: PlayerRequest[];
}

const FALLBACK_TIERS: Tier[] = [
  { tier: 1, wagerUsd: 1000, rewardUsd: 20 },
  { tier: 2, wagerUsd: 5000, rewardUsd: 100 },
  { tier: 3, wagerUsd: 10000, rewardUsd: 250 },
];

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Resize + re-encode a screenshot so uploads stay small and always arrive as a real JPEG. */
async function toJpegDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file could not be read as an image.'));
      i.src = bitmapUrl;
    });
    for (const [maxSide, quality] of [
      [1600, 0.82],
      [1300, 0.7],
      [1000, 0.6],
    ] as const) {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Your browser could not process the image.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length < 3_300_000) return url;
    }
    throw new Error('That image is too large. Try a smaller screenshot.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

interface Props {
  user: ClientUser | null;
  onRequireAuth: () => void;
  onGoToWallet: () => void;
}

/** Homepage announcement + the transfer form. */
export function VipTransferBanner({ user, onRequireAuth, onGoToWallet }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <section className="vipt-card relative isolate overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-br from-[#2a1d0b] via-[#1d1610] to-[#241338] p-5 text-[#F4F0E8] shadow-[0_18px_50px_-22px_rgba(245,158,11,0.45)] sm:p-6">
        <div className="holo-layer" aria-hidden="true" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 text-stone-950 shadow-[0_8px_24px_-6px_rgba(245,158,11,0.7)]">
              <Crown className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3 w-3" /> New · VIP transfer
              </div>
              <h2 className="mt-1.5 font-display text-lg font-extrabold leading-tight sm:text-xl">
                Bring your VIP status to HourDrop
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#cfc7ba] sm:text-sm">
                Coming from another casino? Transfer your VIP and earn up to <b className="text-amber-300">$250 cash</b>.
                Pick a milestone: wager $1,000 → <b>$20</b>, $5,000 → <b>$100</b>, or $10,000 → <b>$250</b>.
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-200/90">
                <Lock className="h-3 w-3" /> A minimum $20 deposit is required to start the transfer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (user ? setOpen(true) : onRequireAuth())}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-5 py-3 text-sm font-extrabold text-stone-950 shadow-lg transition hover:brightness-110 active:scale-[0.98]"
          >
            {user ? 'Start VIP transfer' : 'Sign in to transfer'} <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {open && user && <TransferModal onClose={() => setOpen(false)} onGoToWallet={onGoToWallet} />}
    </>
  );
}

function TransferModal({ onClose, onGoToWallet }: { onClose: () => void; onGoToWallet: () => void }) {
  const [status, setStatus] = useState<TransferStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [platformName, setPlatformName] = useState('');
  const [platformUsername, setPlatformUsername] = useState('');
  const [wager, setWager] = useState('');
  const [tier, setTier] = useState<1 | 2 | 3 | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await apiRequest<TransferStatus>('/api/vip-transfer/status'));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load VIP transfer.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tiers = status?.tiers?.length ? status.tiers : FALLBACK_TIERS;
  const latest = status?.requests?.[0] || null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setImageBusy(true);
    try {
      setImage(await toJpegDataUrl(file));
    } catch (e) {
      setImage(null);
      setError(e instanceof Error ? e.message : 'Could not use that image.');
    } finally {
      setImageBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!tier) return setError('Choose one of the three reward milestones.');
    if (!image) return setError('Attach your betslip screenshot.');
    setBusy(true);
    try {
      await apiRequest('/api/vip-transfer/submit', {
        method: 'POST',
        body: JSON.stringify({
          platformName,
          platformUsername,
          claimedWagerUsd: Number(wager),
          tier,
          betslipImage: image,
        }),
      });
      setImage(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit.');
      void load();
    } finally {
      setBusy(false);
    }
  };

  const input =
    'w-full rounded-xl border border-white/10 bg-[#11100E] px-3 py-2.5 text-sm text-white outline-none placeholder:text-stone-500 focus:border-amber-500';

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="VIP transfer">
      <div className="relative flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-amber-500/30 bg-[#1A1815] text-[#F4F0E8] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-base font-extrabold">VIP transfer</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {!status && !loadError && (
            <div className="flex items-center justify-center py-10 text-stone-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}
          {loadError && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{loadError}</p>}

          {status && (
            <>
              <ol className="space-y-1.5 text-xs text-[#cfc7ba]">
                <li className="flex gap-2"><b className="text-amber-300">1.</b> Deposit at least <b>${status.minDepositUsd}</b> on HourDrop.</li>
                <li className="flex gap-2"><b className="text-amber-300">2.</b> Place a bet on your old platform that hits the random multiplier we give you, and screenshot the betslip.</li>
                <li className="flex gap-2"><b className="text-amber-300">3.</b> Send the form. We review it, then you wager on HourDrop to unlock your cash.</li>
              </ol>

              {/* Waiting / done states */}
              {status.hasPending && latest && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                  <div className="flex items-center gap-2 font-bold text-amber-300"><Clock className="h-4 w-4" /> Waiting for review</div>
                  <p className="mt-1 text-xs text-[#cfc7ba]">
                    {latest.platformName} · {latest.platformUsername}. We will notify you here as soon as an admin has checked it.
                  </p>
                </div>
              )}
              {status.hasApproved && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
                  <div className="flex items-center gap-2 font-bold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Transfer approved</div>
                  <p className="mt-1 text-xs text-[#cfc7ba]">
                    Your wager milestone is active. Keep playing (bets at 1.2x or higher count) and your cash is paid to your Main Wallet automatically when you reach it. Follow your progress in Wager Progress.
                  </p>
                </div>
              )}
              {!status.hasPending && !status.hasApproved && latest?.status === 'rejected' && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
                  <div className="flex items-center gap-2 font-bold text-rose-300"><XCircle className="h-4 w-4" /> Last request not approved</div>
                  {latest.adminNote && <p className="mt-1 text-xs text-[#cfc7ba]">{latest.adminNote}</p>}
                  <p className="mt-1 text-xs text-stone-400">You can fix it and submit again below.</p>
                </div>
              )}

              {/* Deposit gate */}
              {!status.eligible && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-300"><Lock className="h-4 w-4" /> Deposit ${status.minDepositUsd} to unlock</div>
                  <p className="mt-1 text-xs text-[#cfc7ba]">
                    You have deposited ${status.totalDepositedUsd.toFixed(2)} so far. A minimum ${status.minDepositUsd} deposit is needed to start the transfer.
                  </p>
                  <button type="button" onClick={() => { onClose(); onGoToWallet(); }} className="mt-3 cursor-pointer rounded-lg bg-gradient-to-r from-yellow-400 to-orange-500 px-4 py-2 text-xs font-extrabold text-stone-950">
                    Deposit now
                  </button>
                </div>
              )}

              {/* The form */}
              {status.canSubmit && status.challenge && (
                <form onSubmit={submit} className="space-y-4">
                  <div className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-400/15 to-purple-500/10 p-4 text-center">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Your random multiplier</div>
                    <div className="mt-1 font-mono text-4xl font-black text-amber-300">{status.challenge.multiplier.toFixed(2)}x</div>
                    <p className="mt-1.5 text-xs text-[#cfc7ba]">
                      Hit exactly this multiplier on your old platform and screenshot the betslip. Valid until{' '}
                      {new Date(status.challenge.expiresAt).toLocaleDateString()}.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs">
                      <span className="mb-1 block font-semibold text-stone-300">Platform name</span>
                      <input value={platformName} onChange={(e) => setPlatformName(e.target.value)} maxLength={60} required placeholder="e.g. Stake" className={input} />
                    </label>
                    <label className="block text-xs">
                      <span className="mb-1 block font-semibold text-stone-300">Your username there</span>
                      <input value={platformUsername} onChange={(e) => setPlatformUsername(e.target.value)} maxLength={80} required className={input} />
                    </label>
                  </div>

                  <label className="block text-xs">
                    <span className="mb-1 block font-semibold text-stone-300">Total wagered on that platform (USD)</span>
                    <input value={wager} onChange={(e) => setWager(e.target.value)} type="number" min="1" step="any" inputMode="decimal" required placeholder="e.g. 25000" className={input} />
                  </label>

                  <fieldset>
                    <legend className="mb-1.5 text-xs font-semibold text-stone-300">Choose your reward milestone</legend>
                    <div className="grid grid-cols-3 gap-2">
                      {tiers.map((t) => (
                        <button
                          key={t.tier}
                          type="button"
                          onClick={() => setTier(t.tier)}
                          aria-pressed={tier === t.tier}
                          className={`cursor-pointer rounded-xl border p-2.5 text-center transition ${
                            tier === t.tier
                              ? 'border-amber-400 bg-amber-400/15 shadow-[0_0_18px_-6px_rgba(245,158,11,0.8)]'
                              : 'border-white/10 bg-white/[0.03] hover:border-amber-500/50'
                          }`}
                        >
                          <div className="font-mono text-lg font-black text-amber-300">{money(t.rewardUsd)}</div>
                          <div className="text-[10px] text-stone-400">cash</div>
                          <div className="mt-1 text-[11px] font-semibold text-[#cfc7ba]">wager {money(t.wagerUsd)}</div>
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  <div>
                    <span className="mb-1 block text-xs font-semibold text-stone-300">Betslip screenshot</span>
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.03] px-3 py-4 text-xs font-semibold text-stone-300 transition hover:border-amber-500/60"
                    >
                      {imageBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                      {image ? 'Replace screenshot' : 'Upload betslip screenshot'}
                    </button>
                    {image && <img src={image} alt="Betslip preview" className="mt-2 max-h-48 w-full rounded-lg border border-white/10 object-contain" />}
                  </div>

                  {error && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}

                  <button
                    type="submit"
                    disabled={busy || imageBusy}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-4 py-3 text-sm font-extrabold text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    Submit for review
                  </button>
                  <p className="text-center text-[10px] text-stone-500">
                    Only wagers placed on HourDrop after approval (at 1.2x or higher) count toward your milestone.
                  </p>
                </form>
              )}
              {!status.canSubmit && error && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
