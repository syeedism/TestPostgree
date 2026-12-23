import { useCallback, useEffect, useState } from 'react';
import { Plug, Plus, RefreshCw, Save, Star, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Endpoint {
  method: 'GET' | 'POST';
  path: string;
  query: Record<string, string>;
  body: string;
  bodyType: 'json' | 'form';
}
interface PortConfig {
  baseUrl: string;
  auth: {
    type: 'none' | 'header' | 'bearer' | 'query' | 'basic' | 'hmac';
    name: string;
    prefix: string;
    hmacHeader: string;
    hmacAlgo: 'sha256' | 'sha512';
    hmacEncoding: 'hex' | 'base64';
    hmacInput: 'body' | 'timestamp+body' | 'timestamp.body';
    timestampHeader: string;
  };
  headers: Record<string, string>;
  timeoutMs: number;
  games: Endpoint & { listPath: string; imageBase: string; map: { id: string; name: string; image: string; category: string; provider: string; rtp: string } };
  launch: Endpoint & { urlPath: string; mode: 'iframe' | 'redirect' };
}
interface PortSummary {
  id: string;
  name: string;
  enabled: boolean;
  config: PortConfig;
  hasKey: boolean;
  hasSecret: boolean;
  gameCount: number;
  enabledCount: number;
  lastSyncAt: number | null;
}
interface PortGame {
  gameId: string;
  name: string;
  image: string;
  category: string;
  provider: string;
  rtp: string;
  enabled: boolean;
  featured: boolean;
}
interface HookRow {
  id: string;
  at: number;
  method: string;
  headers: string;
  query: string;
  body: string;
  verified: string;
}
interface TestResult {
  ok: boolean;
  error?: string;
  status?: number;
  ms?: number;
  url?: string;
  preview?: string;
  hint?: string;
  itemsFound?: number;
  gamesMapped?: number;
  sample?: { id: string; name: string; image: string; category: string }[];
  launchUrl?: string | null;
  read?: number;
  added?: number;
  total?: number;
  note?: string;
}

const NEW_CONFIG: PortConfig = {
  baseUrl: '',
  auth: { type: 'header', name: 'X-API-Key', prefix: '', hmacHeader: 'X-Signature', hmacAlgo: 'sha256', hmacEncoding: 'hex', hmacInput: 'body', timestampHeader: 'X-Timestamp' },
  headers: {},
  timeoutMs: 15000,
  games: { method: 'GET', path: '/games', query: {}, body: '', bodyType: 'json', listPath: 'games', imageBase: '', map: { id: 'id', name: 'name', image: 'image', category: 'category', provider: 'provider', rtp: 'rtp' } },
  launch: { method: 'POST', path: '/launch', query: {}, body: '{"gameId":"{{gameId}}","playerId":"{{userId}}","username":"{{username}}","currency":"{{currency}}","returnUrl":"{{returnUrl}}"}', bodyType: 'json', urlPath: 'url', mode: 'iframe' },
};

const field = 'w-full bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white';
const mono = `${field} font-mono`;
const label = 'block text-[11px] text-slate-600 dark:text-slate-400 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] p-4 space-y-3';
const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border disabled:opacity-50 disabled:cursor-not-allowed';
const btnPlain = `${btn} bg-slate-100 dark:bg-[#23201C] border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200`;
const btnMain = `${btn} bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white`;

const toJson = (o: Record<string, string>) => (Object.keys(o).length ? JSON.stringify(o, null, 2) : '');

function parseMap(text: string, what: string): Record<string, string> {
  const t = text.trim();
  if (!t) return {};
  try {
    const v = JSON.parse(t) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v as Record<string, string>;
  } catch {
    throw new Error(`${what} must be JSON like {"name": "value"}, or empty.`);
  }
}

/** Admin: connect an outside game provider (or any JSON API) with a key and the provider's documents. */
export function AdminApiPort() {
  const [ports, setPorts] = useState<PortSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [cfg, setCfg] = useState<PortConfig>(NEW_CONFIG);
  const [headersText, setHeadersText] = useState('');
  const [gQueryText, setGQueryText] = useState('');
  const [lQueryText, setLQueryText] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [hasSecret, setHasSecret] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [result, setResult] = useState<{ title: string; data: TestResult } | null>(null);
  const [games, setGames] = useState<PortGame[]>([]);
  const [q, setQ] = useState('');
  const [hooks, setHooks] = useState<HookRow[]>([]);
  const [testGameId, setTestGameId] = useState('');

  const loadPorts = useCallback(async () => {
    try {
      const d = await apiRequest<{ ports: PortSummary[] }>('/api/admin/api-ports');
      setPorts(d.ports);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load.' });
    }
  }, []);

  const loadGames = useCallback(async (id: string, search: string) => {
    try {
      const d = await apiRequest<{ games: PortGame[] }>(`/api/admin/api-ports/${id}/games?q=${encodeURIComponent(search)}`);
      setGames(d.games);
    } catch {
      setGames([]);
    }
  }, []);

  const loadHooks = useCallback(async (id: string) => {
    try {
      const d = await apiRequest<{ hooks: HookRow[] }>(`/api/admin/api-ports/${id}/hooks`);
      setHooks(d.hooks);
    } catch {
      setHooks([]);
    }
  }, []);

  useEffect(() => {
    void loadPorts();
  }, [loadPorts]);

  useEffect(() => {
    if (selected && selected !== 'new') {
      void loadGames(selected, q);
    }
  }, [selected, q, loadGames]);

  const open = (p: PortSummary | null) => {
    setMsg(null);
    setResult(null);
    setApiKey('');
    setApiSecret('');
    if (!p) {
      setSelected('new');
      setName('');
      setEnabled(false);
      setCfg(NEW_CONFIG);
      setHeadersText('');
      setGQueryText('');
      setLQueryText('');
      setHasKey(false);
      setHasSecret(false);
      setGames([]);
      setHooks([]);
      return;
    }
    setSelected(p.id);
    setName(p.name);
    setEnabled(p.enabled);
    setCfg(p.config);
    setHeadersText(toJson(p.config.headers));
    setGQueryText(toJson(p.config.games.query));
    setLQueryText(toJson(p.config.launch.query));
    setHasKey(p.hasKey);
    setHasSecret(p.hasSecret);
    void loadHooks(p.id);
  };

  const setAuth = (patch: Partial<PortConfig['auth']>) => setCfg((c) => ({ ...c, auth: { ...c.auth, ...patch } }));
  const setGames_ = (patch: Partial<PortConfig['games']>) => setCfg((c) => ({ ...c, games: { ...c.games, ...patch } }));
  const setLaunch = (patch: Partial<PortConfig['launch']>) => setCfg((c) => ({ ...c, launch: { ...c.launch, ...patch } }));
  const setMap = (patch: Partial<PortConfig['games']['map']>) => setCfg((c) => ({ ...c, games: { ...c.games, map: { ...c.games.map, ...patch } } }));

  const save = async (): Promise<string | null> => {
    setMsg(null);
    try {
      const config: PortConfig = {
        ...cfg,
        headers: parseMap(headersText, 'Extra headers'),
        games: { ...cfg.games, query: parseMap(gQueryText, 'Games query') },
        launch: { ...cfg.launch, query: parseMap(lQueryText, 'Launch query') },
      };
      setBusy('save');
      const d = await apiRequest<{ ok: boolean; id: string }>('/api/admin/api-ports', {
        method: 'POST',
        body: JSON.stringify({
          id: selected && selected !== 'new' ? selected : undefined,
          name,
          enabled,
          config,
          apiKey: apiKey !== '' ? apiKey : undefined,
          apiSecret: apiSecret !== '' ? apiSecret : undefined,
        }),
      });
      setSelected(d.id);
      setApiKey('');
      setApiSecret('');
      await loadPorts();
      setMsg({ ok: true, text: 'Saved.' });
      return d.id;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
      return null;
    } finally {
      setBusy('');
    }
  };

  // Keys are only kept on the server: after saving, show "set" instead of the key.
  useEffect(() => {
    const p = ports.find((x) => x.id === selected);
    if (p) {
      setHasKey(p.hasKey);
      setHasSecret(p.hasSecret);
    }
  }, [ports, selected]);

  const run = async (kind: 'test-games' | 'test-launch' | 'sync') => {
    const id = await save();
    if (!id) return;
    setBusy(kind);
    setResult(null);
    try {
      const path = kind === 'sync' ? 'sync' : 'test';
      const body = kind === 'test-launch' ? { target: 'launch', gameId: testGameId || undefined } : { target: 'games' };
      const data = await apiRequest<TestResult>(`/api/admin/api-ports/${id}/${path}`, { method: 'POST', body: JSON.stringify(body) });
      setResult({ title: kind === 'sync' ? 'Sync' : kind === 'test-launch' ? 'Launch test' : 'Games test', data });
      if (kind === 'sync') {
        await loadPorts();
        await loadGames(id, q);
      }
    } catch (e) {
      setResult({ title: 'Error', data: { ok: false, error: e instanceof Error ? e.message : 'Request failed.' } });
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    if (!selected || selected === 'new') return;
    if (!window.confirm('Delete this connection and all its imported games?')) return;
    try {
      await apiRequest(`/api/admin/api-ports/${selected}`, { method: 'DELETE' });
      setSelected(null);
      await loadPorts();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not delete.' });
    }
  };

  const patchGames = async (body: unknown) => {
    if (!selected || selected === 'new') return;
    try {
      await apiRequest(`/api/admin/api-ports/${selected}/games`, { method: 'POST', body: JSON.stringify(body) });
      await loadGames(selected, q);
      await loadPorts();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not update.' });
    }
  };

  const hookUrl = selected && selected !== 'new' && typeof window !== 'undefined' ? `${window.location.origin}/api/port/${selected}/hook` : '';
  const a = cfg.auth;

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
            <Plug className="w-4 h-4 text-emerald-500" /> API Port
          </div>
          <button type="button" className={btnMain} onClick={() => open(null)}>
            <Plus className="w-3.5 h-3.5" /> New connection
          </button>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Connect a game provider (or any JSON API) with its key and documents: say where the key goes, how to ask for the game list and the game link, and which fields hold the name and picture. Then press Test, Sync, switch games on and mark Featured. Nothing here moves money.
        </p>
        {ports.length === 0 ? (
          <p className="text-xs text-slate-500">No connections yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {ports.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => open(p)}
                className={`${btn} ${selected === p.id ? 'bg-emerald-600/15 border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'bg-slate-50 dark:bg-[#11100E] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'}`}
              >
                <span className={`w-2 h-2 rounded-full ${p.enabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {p.name}
                <span className="text-[10px] opacity-70">
                  {p.enabledCount}/{p.gameCount} games
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <>
          <div className={card}>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={label}>Name</label>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Provider name" />
              </div>
              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                  Show this connection&apos;s enabled games to players
                </label>
              </div>
            </div>

            <div className="font-semibold text-xs text-slate-800 dark:text-slate-200 pt-1">1. Connection and key</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className={label}>Base URL (from the provider&apos;s documents, must be https)</label>
                <input className={mono} value={cfg.baseUrl} onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} placeholder="https://api.provider.com/v1" />
              </div>
              <div>
                <label className={label}>API key {hasKey ? '(saved, leave empty to keep)' : ''}</label>
                <input className={mono} type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={hasKey ? '••••••••' : 'Paste the key'} />
              </div>
              <div>
                <label className={label}>API secret (only if the provider gives one) {hasSecret ? '(saved)' : ''}</label>
                <input className={mono} type="password" autoComplete="off" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} placeholder={hasSecret ? '••••••••' : 'Optional'} />
              </div>
              <div>
                <label className={label}>How the key is sent</label>
                <select className={field} value={a.type} onChange={(e) => setAuth({ type: e.target.value as PortConfig['auth']['type'] })}>
                  <option value="header">In a header (e.g. X-API-Key)</option>
                  <option value="bearer">Bearer token (Authorization header)</option>
                  <option value="query">In the address (?api_key=...)</option>
                  <option value="basic">Basic login (key:secret)</option>
                  <option value="hmac">Signed (key + HMAC signature of the request)</option>
                  <option value="none">No key</option>
                </select>
              </div>
              {(a.type === 'header' || a.type === 'query' || a.type === 'hmac') && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={label}>{a.type === 'query' ? 'Parameter name' : 'Header name'}</label>
                    <input className={mono} value={a.name} onChange={(e) => setAuth({ name: e.target.value })} />
                  </div>
                  <div>
                    <label className={label}>Text before the key</label>
                    <input className={mono} value={a.prefix} onChange={(e) => setAuth({ prefix: e.target.value })} placeholder="e.g. Token " />
                  </div>
                </div>
              )}
              {a.type === 'hmac' && (
                <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div>
                    <label className={label}>Signature header</label>
                    <input className={mono} value={a.hmacHeader} onChange={(e) => setAuth({ hmacHeader: e.target.value })} />
                  </div>
                  <div>
                    <label className={label}>Algorithm</label>
                    <select className={field} value={a.hmacAlgo} onChange={(e) => setAuth({ hmacAlgo: e.target.value as 'sha256' | 'sha512' })}>
                      <option value="sha256">SHA-256</option>
                      <option value="sha512">SHA-512</option>
                    </select>
                  </div>
                  <div>
                    <label className={label}>Written as</label>
                    <select className={field} value={a.hmacEncoding} onChange={(e) => setAuth({ hmacEncoding: e.target.value as 'hex' | 'base64' })}>
                      <option value="hex">hex</option>
                      <option value="base64">base64</option>
                    </select>
                  </div>
                  <div>
                    <label className={label}>What is signed</label>
                    <select className={field} value={a.hmacInput} onChange={(e) => setAuth({ hmacInput: e.target.value as PortConfig['auth']['hmacInput'] })}>
                      <option value="body">the body</option>
                      <option value="timestamp+body">timestamp + body</option>
                      <option value="timestamp.body">timestamp.body</option>
                    </select>
                  </div>
                  <div>
                    <label className={label}>Timestamp header</label>
                    <input className={mono} value={a.timestampHeader} onChange={(e) => setAuth({ timestampHeader: e.target.value })} />
                  </div>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className={label}>Extra headers (JSON, optional; may use {'{{apiKey}}'} and {'{{apiSecret}}'})</label>
                <textarea className={`${mono} h-16`} value={headersText} onChange={(e) => setHeadersText(e.target.value)} placeholder='{"X-Operator-Id": "my-operator"}' />
              </div>
            </div>

            <div className="font-semibold text-xs text-slate-800 dark:text-slate-200 pt-2">2. Game list</div>
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className={label}>Method</label>
                <select className={field} value={cfg.games.method} onChange={(e) => setGames_({ method: e.target.value as 'GET' | 'POST' })}>
                  <option>GET</option>
                  <option>POST</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className={label}>Path</label>
                <input className={mono} value={cfg.games.path} onChange={(e) => setGames_({ path: e.target.value })} placeholder="/games" />
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Extra query (JSON, optional)</label>
                <textarea className={`${mono} h-14`} value={gQueryText} onChange={(e) => setGQueryText(e.target.value)} placeholder='{"limit": "500"}' />
              </div>
              {cfg.games.method === 'POST' && (
                <div className="sm:col-span-2">
                  <label className={label}>Body (JSON)</label>
                  <textarea className={`${mono} h-14`} value={cfg.games.body} onChange={(e) => setGames_({ body: e.target.value })} />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className={label}>Where the list sits in the answer (e.g. data.games, empty if the answer is the list)</label>
                <input className={mono} value={cfg.games.listPath} onChange={(e) => setGames_({ listPath: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Picture address prefix (only if pictures come as /img/a.png)</label>
                <input className={mono} value={cfg.games.imageBase} onChange={(e) => setGames_({ imageBase: e.target.value })} placeholder="https://cdn.provider.com" />
              </div>
            </div>
            <div className="text-[11px] text-slate-500">Which field is what (use the field names from the answer; &quot;a|b&quot; tries a then b):</div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {(['id', 'name', 'image', 'category', 'provider', 'rtp'] as const).map((k) => (
                <div key={k}>
                  <label className={label}>{k === 'id' ? 'Game ID *' : k.charAt(0).toUpperCase() + k.slice(1)}</label>
                  <input className={mono} value={cfg.games.map[k]} onChange={(e) => setMap({ [k]: e.target.value })} />
                </div>
              ))}
            </div>

            <div className="font-semibold text-xs text-slate-800 dark:text-slate-200 pt-2">3. Open a game (launch)</div>
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className={label}>Method</label>
                <select className={field} value={cfg.launch.method} onChange={(e) => setLaunch({ method: e.target.value as 'GET' | 'POST' })}>
                  <option>GET</option>
                  <option>POST</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className={label}>Path (may use {'{{gameId}}'})</label>
                <input className={mono} value={cfg.launch.path} onChange={(e) => setLaunch({ path: e.target.value })} placeholder="/launch" />
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Extra query (JSON, optional)</label>
                <textarea className={`${mono} h-14`} value={lQueryText} onChange={(e) => setLQueryText(e.target.value)} placeholder='{"game": "{{gameId}}"}' />
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Body (JSON template)</label>
                <textarea className={`${mono} h-24`} value={cfg.launch.body} onChange={(e) => setLaunch({ body: e.target.value })} />
              </div>
              <div>
                <label className={label}>Send body as</label>
                <select className={field} value={cfg.launch.bodyType} onChange={(e) => setLaunch({ bodyType: e.target.value as 'json' | 'form' })}>
                  <option value="json">JSON</option>
                  <option value="form">Form fields</option>
                </select>
              </div>
              <div>
                <label className={label}>Where the game link sits (e.g. data.url)</label>
                <input className={mono} value={cfg.launch.urlPath} onChange={(e) => setLaunch({ urlPath: e.target.value })} />
              </div>
              <div>
                <label className={label}>Open the game</label>
                <select className={field} value={cfg.launch.mode} onChange={(e) => setLaunch({ mode: e.target.value as 'iframe' | 'redirect' })}>
                  <option value="iframe">Inside the site (frame)</option>
                  <option value="redirect">New tab (if the provider blocks frames)</option>
                </select>
              </div>
              <div>
                <label className={label}>Game id to test with (optional)</label>
                <input className={mono} value={testGameId} onChange={(e) => setTestGameId(e.target.value)} placeholder="first synced game" />
              </div>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">
              Placeholders you can use in paths, queries, headers and bodies: {'{{apiKey}} {{apiSecret}} {{userId}} {{username}} {{currency}} {{gameId}} {{lang}} {{returnUrl}} {{sessionId}} {{balance}} {{timestamp}} {{timestampSec}}'}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={btnMain} disabled={!!busy || !name.trim()} onClick={() => void save()}>
                <Save className="w-3.5 h-3.5" /> {busy === 'save' ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className={btnPlain} disabled={!!busy || !name.trim()} onClick={() => void run('test-games')}>
                {busy === 'test-games' ? 'Testing…' : 'Test game list'}
              </button>
              <button type="button" className={btnPlain} disabled={!!busy || !name.trim()} onClick={() => void run('sync')}>
                <RefreshCw className="w-3.5 h-3.5" /> {busy === 'sync' ? 'Syncing…' : 'Sync games'}
              </button>
              <button type="button" className={btnPlain} disabled={!!busy || !name.trim()} onClick={() => void run('test-launch')}>
                {busy === 'test-launch' ? 'Testing…' : 'Test launch'}
              </button>
              {selected !== 'new' && (
                <button type="button" className={`${btn} border-red-400 text-red-600 dark:text-red-400 ml-auto`} onClick={() => void remove()}>
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              )}
            </div>
            {msg && <div className={`text-xs ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{msg.text}</div>}
          </div>

          {result && (
            <div className={card}>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                {result.title}
                <span className={result.data.ok ? 'text-emerald-500' : 'text-red-500'}>{result.data.ok ? '✓ worked' : '✗ needs a change'}</span>
                {typeof result.data.status === 'number' && <span className="font-normal text-slate-500">HTTP {result.data.status} · {result.data.ms} ms</span>}
              </div>
              {result.data.error && <div className="text-xs text-red-600 dark:text-red-400">{result.data.error}</div>}
              {result.data.hint && <div className="text-xs text-amber-600 dark:text-amber-400">{result.data.hint}</div>}
              {result.data.note && <div className="text-xs text-slate-600 dark:text-slate-400">{result.data.note}</div>}
              {typeof result.data.read === 'number' && (
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  Read {result.data.read} games, {result.data.added} new, {result.data.total} in total.
                </div>
              )}
              {typeof result.data.itemsFound === 'number' && (
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  Found {result.data.itemsFound} items, {result.data.gamesMapped} readable as games.
                </div>
              )}
              {result.data.sample && result.data.sample.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {result.data.sample.map((s) => (
                    <div key={s.id} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                      {s.image ? <img src={s.image} alt="" className="w-8 h-8 rounded object-cover" referrerPolicy="no-referrer" /> : <span className="w-8 h-8 rounded bg-slate-200 dark:bg-slate-800" />}
                      <span>
                        {s.name}
                        <span className="block text-[10px] text-slate-500">{s.id} · {s.category}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {result.data.launchUrl && <div className="text-xs font-mono break-all text-slate-700 dark:text-slate-300">Game link: {result.data.launchUrl}</div>}
              {result.data.url && <div className="text-[10px] font-mono break-all text-slate-500">{result.data.url}</div>}
              {result.data.preview && (
                <pre className="max-h-64 overflow-auto rounded-lg bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-slate-800 p-2 text-[10px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">{result.data.preview}</pre>
              )}
            </div>
          )}

          {selected !== 'new' && (
            <div className={card}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-bold text-sm text-slate-900 dark:text-white">Games ({games.length})</div>
                <input className={`${field} !w-48`} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
                <button type="button" className={btnPlain} onClick={() => void patchGames({ all: { enabled: true } })}>Switch all on</button>
                <button type="button" className={btnPlain} onClick={() => void patchGames({ all: { enabled: false } })}>Switch all off</button>
              </div>
              {games.length === 0 ? (
                <p className="text-xs text-slate-500">No games yet. Press Sync games.</p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[28rem] overflow-auto">
                  {games.map((g) => (
                    <div key={g.gameId} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                      {g.image ? <img src={g.image} alt="" className="w-10 h-10 rounded object-cover shrink-0" loading="lazy" referrerPolicy="no-referrer" /> : <span className="w-10 h-10 rounded bg-slate-200 dark:bg-slate-800 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{g.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{g.provider} · {g.category}</div>
                      </div>
                      <button type="button" title="Featured" onClick={() => void patchGames({ updates: [{ gameId: g.gameId, featured: !g.featured }] })} className={`p-1.5 rounded-lg cursor-pointer ${g.featured ? 'text-amber-500' : 'text-slate-400'}`}>
                        <Star className="w-4 h-4" fill={g.featured ? 'currentColor' : 'none'} />
                      </button>
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input type="checkbox" checked={g.enabled} onChange={(e) => void patchGames({ updates: [{ gameId: g.gameId, enabled: e.target.checked }] })} />
                        On
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {selected !== 'new' && (
            <div className={card}>
              <div className="flex items-center gap-2">
                <div className="font-bold text-sm text-slate-900 dark:text-white">Inbound messages from the provider</div>
                <button type="button" className={btnPlain} onClick={() => selected && void loadHooks(selected)}>Refresh</button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Give the provider this address for callbacks. It only records what arrives (so you can read the provider&apos;s documents against real messages); it does not change any balance.
              </p>
              <div className="text-[11px] font-mono break-all text-slate-700 dark:text-slate-300">{hookUrl}</div>
              {hooks.length === 0 ? (
                <p className="text-xs text-slate-500">Nothing received yet.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-auto">
                  {hooks.map((h) => (
                    <div key={h.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-[10px] font-mono text-slate-700 dark:text-slate-300 break-all">
                      <div className="font-bold">{new Date(h.at).toLocaleString()} · {h.method} · signature: {h.verified}</div>
                      <div className="opacity-80">{h.body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
