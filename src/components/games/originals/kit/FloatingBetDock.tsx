import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/**
 * Keeps the main action button (Bet / Cash out) reachable on phones: when the real button has scrolled off
 * screen, a copy floats at the bottom so players never scroll down to rebet and back up to pick.
 * Pass the same click handler and disabled state as the real button. Hidden on large screens.
 */
export function FloatingBetDock({ anchorRef, children }: { anchorRef: RefObject<HTMLElement | null>; children: ReactNode }) {
  const [offscreen, setOffscreen] = useState(false);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
    // The anchor element can be swapped (Bet <-> Cash out), so re-observe on every render of the parent.
  });

  if (!offscreen || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="lg:hidden fixed inset-x-0 bottom-0 z-[46] px-3 pt-6 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] bg-gradient-to-t from-black/70 via-black/35 to-transparent pointer-events-none"
      data-testid="floating-bet-dock"
    >
      <div className="pointer-events-auto mx-auto max-w-md">{children}</div>
    </div>,
    document.body
  );
}
