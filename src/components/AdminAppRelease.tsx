import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Smartphone, Trash2, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';

type Kind = 'player' | 'admin';
interface Release {
  app: Kind;
  version: string;
  notes: string;
  size: number;
  sha256: string;
  uploadedAt: number;
}
const LABEL: Record<Kind, string> = { player: 'HourDrop (players)', admin: 'HourDrop Admin (only you)' };
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Admin: upload an APK (and every later update). Players download it from this website. */
export function AdminAppRelease() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [configured, setConfigured] = useState(true);
  const [app, setApp] = useState<Kind>('player');
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiRequest<{ configured: boolean; releases: Release[] }>('/api/admin/app-release');
      setConfigured(d.configured);
      setReleases(d.releases);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load.' });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const upload = async () => {
    if (!file || !version.trim()) return;
    setMsg(null);
    setProgress(0);
    try {
      // The server database can be briefly down (restart or recovery): keep retrying for up to about 2 minutes.
      const withRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
        for (let tries = 1; ; tries++) {
          try { return await fn(); } catch (e) {
            if (tries >= 10) throw e;
            setMsg({ ok: false, text: 'Server is busy, retrying…' });
            await new Promise((r) => setTimeout(r, Math.min(15000, 2000 * tries)));
            setMsg(null);
          }
        }
      };
      const start = await withRetry(() => apiRequest<{ uploadId: string; chunkBytes: number }>('/api/admin/app-release/start', {
        method: 'POST',
        body: JSON.stringify({ app, version: version.trim(), notes: notes.trim(), size: file.size }),
      }));
      const total = Math.ceil(file.size / start.chunkBytes);
      for (let i = 0; i < total; i++) {
        const piece = file.slice(i * start.chunkBytes, (i + 1) * start.chunkBytes);
        await withRetry(() => apiRequest(`/api/admin/app-release/chunk?uploadId=${encodeURIComponent(start.uploadId)}&index=${i}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: piece,
        }));
        setProgress(Math.round(((i + 1) / total) * 100));
      }
      await withRetry(() => apiRequest('/api/admin/app-release/finish', { method: 'POST', body: JSON.stringify({ uploadId: start.uploadId }) }));
      setMsg({ ok: true, text: `Published version ${version.trim()}. Players can download it now.` });
      setFile(null);
      setVersion('');
      setNotes('');
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Upload failed.' });
    } finally {
      setProgress(null);
    }
  };

  const remove = async (k: Kind) => {
    if (!window.confirm(`Remove the ${LABEL[k]} download from the website?`)) return;
    try {
      await apiRequest(`/api/admin/app-release/${k}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not remove.' });
    }
  };

  const field = 'w-full bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white';
  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Android app downloads</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Upload an APK once, and again for every update. Players download it from this website. Only the newest upload of each app is kept.
            </p>
          </div>
        </div>
        {!configured && <p className="text-xs text-rose-500">The database is not connected, so uploads are unavailable.</p>}
        {releases.length === 0 && configured && <p className="text-xs text-slate-500">Nothing uploaded yet.</p>}
        {releases.map((r) => (
          <div key={r.app} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">{LABEL[r.app]} · v{r.version}</p>
              <p className="text-slate-500">{mb(r.size)} · {new Date(r.uploadedAt).toLocaleString()}</p>
              {r.notes && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{r.notes}</p>}
              <p className="font-mono text-[10px] text-slate-400 break-all">sha256 {r.sha256}</p>
            </div>
            <div className="flex items-center gap-2">
              <a href={r.app === 'admin' ? '/download/hourdrop-admin.apk' : '/download/hourdrop.apk'} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Download className="w-3.5 h-3.5" /> Test download
              </a>
              <button type="button" onClick={() => void remove(r.app)} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs font-semibold text-rose-500 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-600 dark:text-slate-400">Upload a new version</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={app} onChange={(e) => setApp(e.target.value as Kind)} className={field}>
            <option value="player">HourDrop (players)</option>
            <option value="admin">HourDrop Admin (only you)</option>
          </select>
          <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="Version, e.g. 1.2" maxLength={40} className={field} />
        </div>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What is new (optional, shown to players)" maxLength={500} className={field} />
        <input ref={fileRef} type="file" accept=".apk,application/vnd.android.package-archive" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs text-slate-600 dark:text-slate-300" />
        <button
          type="button"
          disabled={!file || !version.trim() || progress !== null || !configured}
          onClick={() => void upload()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" />
          {progress !== null ? `Uploading… ${progress}%` : 'Upload & publish'}
        </button>
        {progress !== null && (
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-amber-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
        {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-500' : 'text-rose-500'}`}>{msg.text}</p>}
        <p className="text-[11px] text-slate-500">Keep this page open until it reaches 100%. A 100 MB app takes a minute or two.</p>
      </div>
    </div>
  );
}
