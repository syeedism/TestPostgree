import { useEffect, useMemo, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { makeQr } from '../lib/qr';

/** "Pair Android app": a one-time secret code the player types into the HourDrop app (works for Google accounts too). */
export function AppPairCard({ bonus }: { bonus?: { amount: number; mult: number } | null }) {
  const [pair, setPair] = useState<{ code: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!pair) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [pair]);
  const [rel, setRel] = useState<{ version: string; notes: string; size: number } | null>(null);
  useEffect(() => {
    apiRequest<{ available: boolean; release: { version: string; notes: string; size: number } | null }>('/api/app/release')
      .then((d) => setRel(d.available ? d.release : null))
      .catch(() => setRel(null));
  }, []);
  const qr = useMemo(() => {
    if (!pair) return null;
    try {
      return makeQr(`HOURDROP-PAIR:${pair.code}`);
    } catch {
      return null;
    }
  }, [pair]);
  const left = pair ? Math.max(0, Math.round((pair.expiresAt - now) / 1000)) : 0;
  const generate = async () => {
    setBusy(true);
    setErr(null);
    try {
      setPair(await apiRequest<{ code: string; expiresAt: number }>('/api/auth/app-pairing', { method: 'POST', body: '{}' }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create a code.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bg-white dark:bg-[#1A1815] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Login code (app and poker site)</h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
            Get a one-time code to sign in without a password: type it on poker.hourdrop.online, or scan the QR (or type the code) in the HourDrop app. It works once and expires in 5 minutes. Never share it: anyone with the code can open your account.
          </p>
          {bonus && bonus.amount > 0 && (
            <p className="mt-1.5 inline-block rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              🎁 Link the app once and get ${bonus.amount.toFixed(2)} in your Bonus Wallet
              {bonus.mult > 0 ? ` (${bonus.mult}x wager to unlock)` : ''}.
            </p>
          )}
        </div>
      </div>
      {rel && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
          <a
            href="/api/app/download/player"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950 font-bold text-xs"
          >
            <Download className="w-3.5 h-3.5" /> Download Android app
          </a>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Version {rel.version} · {(rel.size / 1024 / 1024).toFixed(0)} MB. If Android asks, allow installing from this browser.
          </p>
          {rel.notes && <p className="text-[11px] text-stone-600 dark:text-stone-300">What is new: {rel.notes}</p>}
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void generate()}
        className="px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
      >
        {busy ? 'Creating…' : 'Generate code & QR'}
      </button>
      {pair && left > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          {qr && (
            <svg
              role="img"
              aria-label="QR code to connect the HourDrop app"
              viewBox={`0 0 ${qr.length + 8} ${qr.length + 8}`}
              className="w-40 h-40 rounded-lg bg-white shadow"
              shapeRendering="crispEdges"
            >
              <rect width="100%" height="100%" fill="#fff" />
              {qr.map((row, y) =>
                row.map((dark, x) => (dark ? <rect key={`${x}-${y}`} x={x + 4} y={y + 4} width="1" height="1" fill="#111" /> : null))
              )}
            </svg>
          )}
          <div>
            <p className="font-mono text-2xl font-bold tracking-[0.3em] text-amber-600 dark:text-amber-300">
              {pair.code} <span className="text-xs font-medium tracking-normal text-stone-500">({left}s)</span>
            </p>
            <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
              In the app tap <b>Scan QR</b> and point the camera here, or type the code.
            </p>
          </div>
        </div>
      )}
      {pair && left === 0 && <p className="text-xs text-stone-500">Code expired. Generate a new one.</p>}
      {err && <p className="text-xs text-rose-500">{err}</p>}
    </div>
  );
}
