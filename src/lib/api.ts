import { getCurrentFirebaseIdToken } from './firebase';

let authTokenMemory: string | null = null;
let unauthorizedResumeHandler: (() => Promise<boolean>) | null = null;
let activeResumePromise: Promise<boolean> | null = null;

export function setSessionToken(token: string | null) {
  authTokenMemory = token;
}

export function getSessionToken(): string | null {
  return authTokenMemory;
}

export function registerUnauthorizedResumeHandler(handler: () => Promise<boolean>): void {
  unauthorizedResumeHandler = handler;
}

function isAuthLifecyclePath(path: string): boolean {
  return (
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/register') ||
    path.startsWith('/api/auth/google') ||
    path.startsWith('/api/auth/verify-2fa') ||
    path.startsWith('/api/auth/password/forgot') ||
    path.startsWith('/api/auth/password/reset') ||
    path.startsWith('/api/auth/firebase-resume') ||
    path.startsWith('/api/auth/logout') ||
    path.startsWith('/api/bootstrap')
  );
}

async function runSingleFlightResume(): Promise<boolean> {
  if (!unauthorizedResumeHandler) return false;
  if (!activeResumePromise) {
    activeResumePromise = unauthorizedResumeHandler().finally(() => {
      activeResumePromise = null;
    });
  }
  return activeResumePromise;
}

/** A random ID kept by this phone/browser, so one person running several accounts can be spotted. */
function deviceId(): string {
  try {
    let id = localStorage.getItem('hd_device_id');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('hd_device_id', id);
    }
    return id;
  } catch {
    return '';
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const buildHeaders = async (forceRefreshToken = false): Promise<Headers> => {
    const headers = new Headers(options.headers || {});
    const device = deviceId();
    if (device) headers.set('X-Device-Id', device);
    if (!headers.has('Content-Type') && options.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (authTokenMemory) {
      headers.set('Authorization', `Bearer ${authTokenMemory}`);
    }
    if (!headers.has('X-Firebase-Id-Token')) {
      const fbToken = await getCurrentFirebaseIdToken(forceRefreshToken).catch(() => null);
      if (fbToken) {
        headers.set('X-Firebase-Id-Token', fbToken);
      }
    }
    return headers;
  };

  let res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: await buildHeaders(false),
  });

  if (res.status === 401 && !isAuthLifecyclePath(path) && unauthorizedResumeHandler) {
    const resumed = await runSingleFlightResume().catch(() => false);
    if (resumed) {
      res = await fetch(path, {
        ...options,
        credentials: 'include',
        headers: await buildHeaders(true),
      });
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string }).error || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

/** Fetches a protected file (for example a chat picture) as a Blob, sending the same login headers as apiRequest. */
export async function fetchAuthedBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  if (authTokenMemory) headers.set('Authorization', `Bearer ${authTokenMemory}`);
  const fbToken = await getCurrentFirebaseIdToken(false).catch(() => null);
  if (fbToken) headers.set('X-Firebase-Id-Token', fbToken);
  const res = await fetch(path, { credentials: 'include', headers });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.blob();
}
