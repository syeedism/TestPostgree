import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { audioCore } from '../lib/audioCore';
import { gameMusic } from '../lib/gameMusic';

/**
 * Reusable HourDrop intro animation ("the patch").
 *
 * The video lives at one path (BRAND_INTRO_SRC). Any screen or game can play it:
 *
 *   <BrandIntro />                          // full-screen, every time (site startup)
 *   <BrandIntro onDone={start} />           // full-screen, then call onDone
 *   <BrandIntro seenKey="game:studio-slot" onDone={start} />  // only once per browser session
 *   <BrandIntro variant="inline" ... />     // fills its parent box instead of the screen
 *
 * To change the animation for the whole site, replace public/assets/startup-animation.mp4.
 */
export const BRAND_INTRO_SRC = '/assets/startup-animation.mp4?v=2';
/** HourDrop Studio logo reveal, played when a Studio slot opens (replace public/assets/studio-intro.mp4 to change it). */
export const STUDIO_INTRO_SRC = '/assets/studio-intro.mp4?v=1';

interface BrandIntroProps {
  /** Called once when the intro ends, is skipped, or cannot play. */
  onDone?: () => void;
  /** If set, the intro plays only once per browser session for this key. */
  seenKey?: string;
  /** 'screen' covers the viewport, 'inline' fills the parent (parent must be position:relative). */
  variant?: 'screen' | 'inline' | 'cover';
  /** Show the Skip button (default true). */
  skippable?: boolean;
  label?: string;
  /** Video to play (default: the site startup animation). */
  src?: string;
}

function wasSeen(key?: string) {
  if (!key) return false;
  try {
    return sessionStorage.getItem(`hd-intro:${key}`) === '1';
  } catch {
    return false;
  }
}

function markSeen(key?: string) {
  if (!key) return;
  try {
    sessionStorage.setItem(`hd-intro:${key}`, '1');
  } catch {
    /* storage can be blocked; the intro just plays again */
  }
}

export function BrandIntro({ onDone, seenKey, variant = 'screen', skippable = true, label = 'HourDrop', src = BRAND_INTRO_SRC }: BrandIntroProps) {
  const [dismissed, setDismissed] = useState(() => wasSeen(seenKey));
  const [exiting, setExiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const vref = useRef<HTMLVideoElement | null>(null);
  const [reduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  const finish = useCallback(() => {
    if (exiting) return;
    setExiting(true);
    markSeen(seenKey);
    window.setTimeout(() => {
      setDismissed(true);
      onDone?.();
    }, 280);
  }, [exiting, onDone, seenKey]);

  // Already seen this session: tell the caller straight away.
  useEffect(() => {
    if (wasSeen(seenKey)) onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No video (error or reduced motion): hold the logo briefly, then continue.
  useEffect(() => {
    if (dismissed || (!reduced && !failed)) return;
    const t = window.setTimeout(finish, reduced ? 350 : 1200);
    return () => window.clearTimeout(t);
  }, [dismissed, reduced, failed, finish]);

  // The intro videos carry a soundtrack: play it with sound unless the player muted audio.
  // Browsers may refuse unmuted autoplay before the first tap; then fall back to silent playback.
  useEffect(() => {
    if (dismissed) return;
    const v = vref.current;
    if (!v) return;
    v.muted = audioCore.muted;
    v.volume = 0.9;
    void v.play().catch(() => {
      v.muted = true;
      void v.play().catch(() => {});
    });
    const off = audioCore.onMuteChange((m) => {
      v.muted = m;
    });
    return off;
  }, [dismissed, failed, reduced]);

  // Keep the game's background music out of the way while the intro soundtrack plays.
  useEffect(() => {
    if (dismissed || failed || reduced) return;
    gameMusic.duck(true);
    return () => gameMusic.duck(false);
  }, [dismissed, failed, reduced]);

  if (dismissed) return null;

  const frame = variant === 'inline' ? 'absolute inset-0 z-20' : variant === 'cover' ? 'fixed inset-0 z-[120]' : 'fixed inset-0 z-[100]';

  const node = (
    <div
      role="status"
      aria-label={`Loading ${label}`}
      className={`${frame} bg-[#11100E] flex items-center justify-center select-none overflow-hidden transition-all duration-300 ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {!failed && !reduced && variant === 'cover' ? (
        <>
          {/* Blurred copy fills the whole screen; the sharp video sits on top without cropping. */}
          <video src={src} autoPlay muted playsInline loop aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl" />
          <video
            ref={vref}
            src={src}
            autoPlay
            playsInline
            preload="auto"
            onEnded={finish}
            onError={() => setFailed(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress(Math.min(1, v.currentTime / v.duration));
            }}
            aria-hidden="true"
            className="relative h-full max-h-full w-auto max-w-full object-contain"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/85 to-transparent" />
          <div className="absolute inset-x-0 bottom-9 flex flex-col items-center gap-2 px-8">
            <div className="text-[11px] font-bold uppercase tracking-[0.35em] text-amber-200/90">{progress < 1 ? 'Loading' : 'Ready'} · {label}</div>
            <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-white/10 ring-1 ring-amber-300/30">
              <div className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        </>
      ) : !failed && !reduced ? (
        <video
          ref={vref}
          src={src}
          autoPlay
          playsInline
          preload="auto"
          onEnded={finish}
          onError={() => setFailed(true)}
          aria-hidden="true"
          className={
            variant === 'screen'
              ? 'max-h-[78dvh] h-[min(78dvh,720px)] aspect-[9/16] max-w-[90vw] rounded-[2rem] object-cover border border-amber-400/35 shadow-[0_24px_70px_-12px_rgba(245,158,11,0.42)]'
              : 'w-full h-full object-cover'
          }
        />
      ) : null}
      {skippable && (
        <button
          type="button"
          onClick={finish}
          aria-label="Skip intro animation"
          className={`absolute ${variant === 'cover' ? 'right-4 top-4' : 'bottom-4'} rounded-full border border-amber-400/30 bg-black/40 px-4 py-2 text-xs font-medium text-amber-100 backdrop-blur hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300`}
        >
          Skip
        </button>
      )}
    </div>
  );
  return variant === 'cover' && typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
