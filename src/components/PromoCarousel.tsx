import { useCallback, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import type { PromoBannerConfig } from '../types';
import { isPromoExternalTarget } from '../lib/promoLinks';

export interface PromoStyle {
  glow: string;
  kicker: string;
  cta: string;
  Icon: LucideIcon;
  iconBox: string;
}

interface Props {
  promos: PromoBannerConfig[];
  getStyle: (accent: PromoBannerConfig['accentColor']) => PromoStyle;
  onCta: (target: PromoBannerConfig['ctaTarget']) => void;
  /** Seconds between automatic moves to the next banner. */
  intervalSec?: number;
}

/**
 * Short promo banners in a row that players swipe side by side. With more than one banner it moves on
 * by itself every few seconds, loops back to the first, and waits while the player touches, swipes or
 * hovers it, or when the tab is in the background.
 */
export function PromoCarousel({ promos, getStyle, onCta, intervalSec = 5 }: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const lastTouch = useRef(0);
  const activeRef = useRef(0);
  activeRef.current = active;
  const count = promos.length;

  const goTo = useCallback((idx: number, smooth = true) => {
    const track = trackRef.current;
    if (!track || count === 0) return;
    const i = ((idx % count) + count) % count;
    const slide = track.children[i] as HTMLElement | undefined;
    if (!slide) return;
    track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: smooth ? 'smooth' : 'auto' });
  }, [count]);

  // Which banner is showing, from where the row is scrolled to.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const w = track.clientWidth || 1;
        setActive(Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / w))));
      });
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener('scroll', onScroll);
    };
  }, [count]);

  // Move on by itself.
  useEffect(() => {
    if (count <= 1 || held) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - lastTouch.current < intervalSec * 1000) return;
      goTo(activeRef.current + 1);
    }, intervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [count, held, intervalSec, goTo]);

  if (count === 0) return null;

  const touch = () => { lastTouch.current = Date.now(); };

  return (
    <section
      aria-label="Promotional announcements"
      aria-roledescription="carousel"
      className="hd-promo min-w-0 animate-fade-up"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onPointerDown={() => { setHeld(true); touch(); }}
      onPointerUp={() => { setHeld(false); touch(); }}
      onPointerCancel={() => { setHeld(false); touch(); }}
      onTouchStart={() => { setHeld(true); touch(); }}
      onTouchEnd={() => { setHeld(false); touch(); }}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      <div ref={trackRef} className="hd-promo-track" data-testid="promo-track">
        {promos.map((p, i) => {
          const style = getStyle(p.accentColor);
          const Icon = style.Icon;
          return (
            <div
              key={p.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}: ${p.title}`}
              aria-hidden={i !== active}
              className="hd-promo-slide relative overflow-hidden rounded-2xl border border-[var(--hd-line)] bg-white dark:bg-night-900"
            >
              <div aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${style.glow}`} />
              <div className="relative z-10 flex items-center gap-3 px-3.5 py-3 sm:px-4">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${style.iconBox}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-[10.5px] font-bold uppercase tracking-wide ${style.kicker}`}>{p.badge}</div>
                  <h2 className="font-display truncate text-[14px] font-extrabold leading-snug tracking-tight text-stone-950 sm:text-base dark:text-white">
                    {p.title}
                  </h2>
                  {p.subtitle && (
                    <p className="truncate text-[11.5px] leading-snug text-stone-600 dark:text-stone-300">{p.subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  tabIndex={i === active ? 0 : -1}
                  onClick={() => onCta(p.ctaTarget)}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap shadow-sm ${style.cta}`}
                >
                  <span className="max-w-[7.5rem] truncate">{p.ctaText}</span>
                  {isPromoExternalTarget(p.ctaTarget) ? (
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="mt-1.5 flex items-center justify-center gap-2">
          <button type="button" onClick={() => { touch(); goTo(active - 1); }} className="hd-promo-arrow" aria-label="Previous promotion">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose a promotion">
            {promos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={p.title}
                onClick={() => { touch(); goTo(i); }}
                className={`hd-promo-dot ${i === active ? 'is-active' : ''}`}
              />
            ))}
          </div>
          <button type="button" onClick={() => { touch(); goTo(active + 1); }} className="hd-promo-arrow" aria-label="Next promotion">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}
