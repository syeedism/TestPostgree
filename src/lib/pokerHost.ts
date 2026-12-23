/// <reference types="vite/client" />
// Poker on its own address. Redirects stay off until VITE_POKER_HOST is set when the site is built.
const POKER_HOST: string = import.meta.env.VITE_POKER_HOST || '';

export const isPokerHost = typeof window !== 'undefined' && window.location.hostname.startsWith('poker.');
export const shouldSendToPoker = Boolean(POKER_HOST) && !isPokerHost;

export function sendToPoker(): void {
  const from = new URLSearchParams(window.location.search);
  const to = new URLSearchParams();
  for (const key of ['poker', 'mtt']) {
    const value = from.get(key);
    if (value) to.set(key, value);
  }
  try {
    const mtt = sessionStorage.getItem('hd-open-mtt');
    if (mtt) {
      if (mtt !== '*') to.set('mtt', mtt);
      sessionStorage.removeItem('hd-open-mtt');
    }
  } catch { /* storage can be unavailable */ }

  const query = to.toString();
  const url = `https://${POKER_HOST}/${query ? `?${query}` : ''}`;
  // A link straight to poker is replaced, so the Back button does not bounce the player here again.
  const direct = from.has('poker') || from.has('mtt') || from.get('app') === 'poker' || from.get('game') === 'poker';
  if (direct) window.location.replace(url);
  else window.location.assign(url);
}
