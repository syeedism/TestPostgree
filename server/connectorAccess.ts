// The locked door for the Claude admin connector. Off unless HD_CONNECTOR_KEY (32+ characters) is set.
import crypto from 'node:crypto';

// Never reachable through the connector: wipes, imports, fund sweeps, secrets, ID documents,
// anything that changes where money goes, and anything that changes who has access.
const ALWAYS_BLOCKED = [
  /^\/admin\/(flush-db|import-firestore|app-pairing|push|ai|api-ports|kyc-documents)(\/|$)/,
  /^\/admin\/users\/[^/]+\/kyc-documents$/,
  /^\/admin\/telegram\/setup$/,
  /^\/admin\/hd-wallet\/(?!status$)/,
];
// Turning automatic payouts on or off stays in the admin panel only.
const READ_ONLY = [/^\/admin\/auto-withdraw(\/|$)/, /^\/admin\/(deposit-currencies|app-release)(\/|$)/, /^\/admin\/users\/[^/]+\/deposit-addresses$/];

export function isConnectorAllowed(method: string, path: string): boolean {
  if (!/^[A-Za-z0-9/_:-]+$/.test(path)) return false;
  // Express matches paths case-insensitively and ignores a trailing slash, so compare the same way.
  const p = path.toLowerCase().replace(/\/+$/, '');
  if (!/^\/(admin|poker\/admin)\/|^\/poker\/mtt\/[^/]+\/add-player$/.test(p)) return false;
  if (ALWAYS_BLOCKED.some((re) => re.test(p))) return false;
  return method === 'GET' || !READ_ONLY.some((re) => re.test(p));
}

export function hasConnectorKey(header: unknown, key = (process.env.HD_CONNECTOR_KEY || '').trim()): boolean {
  if (key.length < 32 || typeof header !== 'string') return false;
  const a = Buffer.from(header);
  const b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
