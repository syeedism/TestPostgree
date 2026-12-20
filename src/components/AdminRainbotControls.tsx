import { useState } from 'react';
import { apiRequest } from '../lib/api';
import {
  RAINBOT_DEFAULT_NAME,
  RAINBOT_MESSAGE_DEFS,
  type RainbotMessageKey,
} from '../lib/rainbotMessages';
import type { SiteSettings } from '../types';

interface Props {
  siteDraft: SiteSettings;
  setSiteDraft: React.Dispatch<React.SetStateAction<SiteSettings>>;
}

const field =
  'w-full bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white';

export function AdminRainbotControls({ siteDraft, setSiteDraft }: Props) {
  const [say, setSay] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (key: RainbotMessageKey, patch: { enabled?: boolean; template?: string }) =>
    setSiteDraft((p) => ({
      ...p,
      rainbotMessages: {
        ...(p.rainbotMessages || {}),
        [key]: { enabled: true, template: '', ...(p.rainbotMessages?.[key] || {}), ...patch },
      },
    }));

  const send = async () => {
    if (!say.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await apiRequest('/api/admin/chat/rainbot-say', { method: 'POST', body: JSON.stringify({ text: say }) });
      setSay('');
      setMsg({ ok: true, text: 'Posted to chat as Rainbot.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not post.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="col-span-full mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={siteDraft.rainbotEnabled !== false}
            onChange={(e) => setSiteDraft((p) => ({ ...p, rainbotEnabled: e.target.checked }))}
          />
          Rainbot chat messages enabled (rain still runs when off; only the chat posts stop)
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          Bot name
          <input
            type="text"
            maxLength={24}
            value={siteDraft.rainbotName ?? RAINBOT_DEFAULT_NAME}
            onChange={(e) => setSiteDraft((p) => ({ ...p, rainbotName: e.target.value }))}
            className={`${field} w-36`}
          />
        </label>
      </div>

      {RAINBOT_MESSAGE_DEFS.map((def) => {
        const cfg = siteDraft.rainbotMessages?.[def.key];
        const enabled = cfg?.enabled !== false;
        return (
          <div key={def.key} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={enabled} onChange={(e) => update(def.key, { enabled: e.target.checked })} />
                {def.label}
              </label>
              <button
                type="button"
                onClick={() => update(def.key, { template: '' })}
                className="text-[10px] underline text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Reset to default
              </button>
            </div>
            <textarea
              rows={2}
              maxLength={500}
              disabled={!enabled}
              value={cfg?.template ?? ''}
              placeholder={def.defaultTemplate}
              onChange={(e) => update(def.key, { template: e.target.value })}
              className={`${field} font-mono disabled:opacity-50`}
            />
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              Placeholders: {def.placeholders.map((k) => `{${k}}`).join(' ')} · empty = default text
            </p>
          </div>
        );
      })}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          maxLength={280}
          value={say}
          onChange={(e) => setSay(e.target.value)}
          placeholder="Post a custom message to chat as Rainbot…"
          className={field}
        />
        <button
          type="button"
          disabled={busy || !say.trim()}
          onClick={() => void send()}
          className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          Post as Rainbot
        </button>
      </div>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600' : 'text-red-600'}`}>{msg.text}</p>}
      <p className="text-[10px] text-slate-500 dark:text-slate-400">
        Edits are saved with the rest of the site settings (Save button below).
      </p>
    </div>
  );
}
