import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

const AEGT = 'https://aegtverify.vercel.app';

/** A button that opens AEGT's own verification page inside the popup. The photos go there, not to us. */
export function AegtFrame({ level, onDone }: { level: 1 | 2; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!url) return;
    const heard = (e: MessageEvent) => {
      if (e.origin === AEGT && e.data?.source === 'aegt' && e.data?.done) onDone();
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, [url, onDone]);

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      setUrl((await apiRequest<{ url: string }>('/api/kyc/aegt-start', { method: 'POST', body: JSON.stringify({ level }) })).url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the verification.');
    } finally {
      setBusy(false);
    }
  };

  if (url) {
    return (
      <div className="space-y-2">
        <iframe src={url} title="AEGT Verify identity check" allow="camera" className="h-[65dvh] w-full rounded-lg border border-stone-300 dark:border-[var(--hd-line)] bg-slate-950" />
        <p className="text-[11px] text-stone-600 dark:text-stone-400">
          Trouble with the camera or upload? <a href={url} target="_blank" rel="noreferrer" className="underline">Open it in a new tab</a>, then reopen this window.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-stone-600 dark:text-stone-400">You will add your photos on AEGT Verify, our verification service. We do not receive or store them. AEGT checks them, including with AI.</p>
      {error && <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
      <button type="button" onClick={() => void start()} disabled={busy} className="w-full px-4 py-2.5 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50">
        {busy ? 'Opening...' : 'Verify with AEGT'}
      </button>
    </div>
  );
}
