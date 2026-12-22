import { useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { fetchAuthedBlob } from '../lib/api';

const cache = new Map<string, string>();

/** A picture inside a private support chat. Loads with the player's login, tap to enlarge. */
export function SupportImage({ mediaId, base = 'support', mime }: { mediaId: string; base?: 'support' | 'chat'; mime?: string }) {
  // Documents (PDF, Word, ...) are sent as "type;name=<file name>": show a download button instead of a picture.
  if (mime && !mime.startsWith('image/')) return <SupportFile mediaId={mediaId} mime={mime} />;
  return <SupportPicture mediaId={mediaId} base={base} />;
}

function SupportFile({ mediaId, mime }: { mediaId: string; mime: string }) {
  const [busy, setBusy] = useState(false);
  const name = (() => {
    const part = mime.split(';name=')[1];
    try {
      return part ? decodeURIComponent(part) : 'file';
    } catch {
      return 'file';
    }
  })();
  const download = async () => {
    setBusy(true);
    try {
      const blob = await fetchAuthedBlob(`/api/support/media/${encodeURIComponent(mediaId)}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void download()} disabled={busy} className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-black/10 bg-black/5 px-2.5 py-1.5 text-left text-xs font-semibold dark:border-white/10 dark:bg-white/10">
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate">{busy ? 'Downloading…' : name}</span>
    </button>
  );
}

function SupportPicture({ mediaId, base }: { mediaId: string; base: 'support' | 'chat' }) {
  const [src, setSrc] = useState<string | null>(cache.get(mediaId) ?? null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (cache.has(mediaId)) {
      setSrc(cache.get(mediaId)!);
      return;
    }
    let alive = true;
    fetchAuthedBlob(`/api/${base}/media/${encodeURIComponent(mediaId)}`)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        cache.set(mediaId, url);
        if (alive) setSrc(url);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [mediaId]);

  if (failed) return <div className="text-[10px] italic opacity-70">Picture unavailable</div>;
  if (!src) return <div className="h-28 w-40 animate-pulse rounded-lg bg-black/10 dark:bg-white/10" aria-label="Loading picture" />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block cursor-zoom-in" aria-label="Open picture">
        <img src={src} alt="Attached" className="max-h-52 max-w-full rounded-lg border border-black/10 object-cover dark:border-white/10" loading="lazy" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 p-4" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white" aria-label="Close picture">
            <X className="h-5 w-5" />
          </button>
          <img src={src} alt="Attached, enlarged" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </>
  );
}
