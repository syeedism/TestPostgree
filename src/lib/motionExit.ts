/**
 * Plays a short closing animation for popups that React removes at once.
 *
 * Just before a click, tap or key press (the usual ways something closes), it notes where each open
 * popup sits. When one of them leaves the page, a look-alike copy is shown at the same spot for a
 * moment and fades out. The copy can't be clicked and is hidden from screen readers.
 * Popups that already animate their own closing, or hold a game frame, video or canvas, are skipped.
 */
const MOTION_SELECTOR = [
  '.fixed.inset-0[role="dialog"]',
  '.fixed.inset-0[aria-modal="true"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[data-motion]:not([data-motion="none"])',
].join(',');

const OWN_EXIT = /animate-[\w-]*-out\b|\bfade-out\b|hd-cashier-out|\bis-closing\b|\bclosing\b/;
const MAX_PER_BATCH = 3;

type Snapshot = { rect: DOMRect; parent: Element | null };
const seen = new WeakMap<Element, Snapshot>();

function exitKind(el: Element): string {
  const motion = el.getAttribute('data-motion');
  if (motion === 'drawer-left' || motion === 'drawer-right') return motion;
  if (motion === 'drop' || el.matches('[role="menu"], [role="listbox"]')) return 'drop';
  if (motion === 'overlay' || el.matches('.fixed.inset-0')) return 'fade';
  return 'pop';
}

function hasOwnExit(el: Element): boolean {
  if (OWN_EXIT.test(el.getAttribute('class') ?? '')) return true;
  const first = el.firstElementChild;
  return !!first && OWN_EXIT.test(first.getAttribute('class') ?? '');
}

function snapshot(): void {
  document.querySelectorAll(MOTION_SELECTOR).forEach((el) => {
    // nested matches inside another popup ride along with their parent
    if (el.parentElement?.closest(MOTION_SELECTOR)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return;
    seen.set(el, { rect, parent: el.parentElement });
  });
}

function playExit(el: Element, snap: Snapshot): void {
  if (!(el instanceof HTMLElement)) return;
  if (hasOwnExit(el)) return;
  if (el.querySelector('iframe, video, canvas')) return;
  const { rect } = snap;
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.classList.add('hd-m-leaving');
  ghost.setAttribute('data-hd-exit', exitKind(el));
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('id');
  ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  ghost.setAttribute('inert', '');
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    right: 'auto',
    bottom: 'auto',
    margin: '0',
    translate: 'none',
    zIndex: '2147483000',
  } as Partial<CSSStyleDeclaration>);
  // keep inherited colours and spacing variables from the popup's old spot
  const host = snap.parent && snap.parent.isConnected ? snap.parent : document.body;
  const vars = getComputedStyle(host);
  ['--wallet-accent', '--hd-line', '--valence-surface', '--valence-text'].forEach((v) => {
    const val = vars.getPropertyValue(v);
    if (val) ghost.style.setProperty(v, val);
  });
  document.body.appendChild(ghost);
  const done = () => ghost.remove();
  ghost.addEventListener('animationend', done, { once: true });
  window.setTimeout(done, 400);
}

export function installMotionExit(): void {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', snapshot, opts);
  window.addEventListener('keydown', snapshot, opts);
  window.addEventListener('touchstart', snapshot, opts);

  const observer = new MutationObserver((records) => {
    if (reduce?.matches) return;
    const leaving: Array<[Element, Snapshot]> = [];
    for (const r of records) {
      r.removedNodes.forEach((node) => {
        if (!(node instanceof Element) || node.isConnected) return;
        const candidates = node.matches(MOTION_SELECTOR) ? [node] : Array.from(node.querySelectorAll(MOTION_SELECTOR));
        for (const el of candidates) {
          const snap = seen.get(el);
          if (snap) leaving.push([el, snap]);
          if (leaving.length > MAX_PER_BATCH) return;
        }
      });
    }
    // a whole page swap removes many at once: no animation then
    if (leaving.length === 0 || leaving.length > MAX_PER_BATCH) return;
    for (const [el, snap] of leaving) {
      seen.delete(el);
      playExit(el, snap);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
