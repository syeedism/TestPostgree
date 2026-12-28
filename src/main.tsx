import './styles/originals-animations.css';
import './styles/home-grid.css';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';
import './styles/nightfall.css';
import './styles/cashier.css';
import './styles/motion.css';
import {installMotionExit} from './lib/motionExit';
import {applyTheme, getStoredTheme} from './lib/theme';

applyTheme(getStoredTheme());
installMotionExit();

// Affiliate link: remember ?ref=CODE until the visitor signs up.
try {
  const ref = new URLSearchParams(window.location.search).get('ref');
  if (ref && /^[A-Za-z0-9]{4,16}$/.test(ref)) localStorage.setItem('hd_ref', ref.toUpperCase());
} catch {
  // storage unavailable: referral simply isn't remembered
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({immediate: true});
}

// The native app opens games here with ?handoff=CODE: trade the one-time code for a session, then load the lobby.
async function consumeAppHandoff(): Promise<void> {
  try {
    const qs = new URLSearchParams(window.location.search);
    const code = qs.get('handoff');
    if (!code) return;
    const res = await fetch('/api/auth/app-pair', {
      method: 'POST',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({code}),
    });
    qs.delete('handoff');
    void res; // the session cookie is set by the response itself
    window.history.replaceState(null, '', `${window.location.pathname}?${qs.toString()}`);
  } catch {
    // fall through: the site opens signed out and the player can sign in normally
  }
}

void consumeAppHandoff().finally(() => createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
));
