import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders a dialog so it covers the screen the player is actually looking at.
 *
 * Inside a floating game window every `fixed` element is anchored to the scrolling page content, so dialogs
 * showed up halfway down the page (or off-screen) and the top of the window looked blank. This portals the
 * dialog to the window's fixed overlay layer (`data-modal-host`), or to <body> when not inside a window.
 */
export function ModalPortal({ children }: { children: ReactNode }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<Element | null>(null);

  useLayoutEffect(() => {
    const win = marker.current?.closest('[data-game-window]');
    setHost(win?.querySelector('[data-modal-host]') ?? document.body);
  }, []);

  return (
    <>
      <span ref={marker} hidden />
      {host && createPortal(<div className="pointer-events-auto">{children}</div>, host)}
    </>
  );
}
