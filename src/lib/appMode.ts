/**
 * True when the site runs inside the HourDrop mobile app (its own browser shell, or a page the app opened
 * with ?app=...). The flag is kept for the browser tab only (sessionStorage), so a normal Chrome visit never loses Google sign-in.
 * Google refuses sign-in inside app browsers, so the app uses email + password only.
 */
const KEY = 'hd_app_mode';

export function isAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (/HourDropApp/i.test(navigator.userAgent)) return true;
    if (new URLSearchParams(window.location.search).has('app')) {
      window.sessionStorage.setItem(KEY, '1');
      return true;
    }
    return window.sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** The app opens the site with ?login=1 from its Sign in buttons: show the login form straight away. */
export function wantsLoginOnLoad(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const qs = new URLSearchParams(window.location.search);
    return qs.get('login') === '1' || qs.get('app') === 'admin';
  } catch {
    return false;
  }
}

const ADMIN_KEY = 'hd_admin_app';

/** True inside the separate HourDrop Admin app (opened with ?app=admin): go straight to the admin console. */
export function isAdminApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('app') === 'admin') {
      window.sessionStorage.setItem(ADMIN_KEY, '1');
      return true;
    }
    return window.sessionStorage.getItem(ADMIN_KEY) === '1';
  } catch {
    return false;
  }
}
