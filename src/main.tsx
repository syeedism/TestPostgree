import './styles/originals-animations.css';
import './styles/home-grid.css';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';
import {applyTheme, getStoredTheme} from './lib/theme';

applyTheme(getStoredTheme());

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

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
