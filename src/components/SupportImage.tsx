import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fetchAuthedBlob } from '../lib/api';

const cache = new Map<string, string>();

/** A picture inside a private support chat. Loads with the player's login, tap to enlarge. */
export function SupportImage({ mediaId }: { mediaId: string }) {
  const [src, setSrc] = useState<string | null>(cache.get(mediaId) ?? null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (cache.has(mediaId)) {
      setSrc(cache.get(mediaId)!);
      return;
    }
    let alive = true;
    fetchAuthedBlob(`/api/support/media/${encodeURIComponent(mediaId)}`)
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
