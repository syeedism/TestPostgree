import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Gift, Mail, Save, Search, Send, ShieldAlert, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { EmailLogRecord } from '../types';

interface EmailTemplate {
  id: string;
  name: string;
  badge: string;
  subject: string;
  headline: string;
  message: string;
  promoCode?: string;
  ctaLabel?: string;
  updatedAt: number;
}

interface PlayerCheck {
  userId: string;
  username: string;
  email: string;
  canSend: boolean;
  skip?: string;
  skipLabel?: string;
}

interface SendResult extends PlayerCheck {
  status: 'sent' | 'skipped' | 'queued_no_provider' | 'failed';
  error?: string;
}

const EMPTY = { name: '', badge: 'PERSONAL OFFER', subject: '', headline: '', message: '', promoCode: '', ctaLabel: '' };

const input =
  'w-full bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white';
const label = 'block text-[11px] text-slate-600 dark:text-slate-400 mb-1';

export default function AdminPersonalEmailPanel(props: {
  cashCodes?: Array<{ id: string; code: string; amountUsdt: number; enabled: boolean }>;
  onLogs?: (logs: EmailLogRecord[]) => void;
}) {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [form, setForm] = useState({ ...EMPTY });
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlayerCheck[]>([]);
  const [chosen, setChosen] = useState<PlayerCheck[]>([]);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewSubject, setPreviewSubject] = useState('');
  const [testTo, setTestTo] = useState('');
  const [senders, setSenders] = useState<string[]>(['support@hourdrop.online', 'admin@hourdrop.online']);
  const [sender, setSender] = useState('support@hourdrop.online');
  const [previewFrom, setPreviewFrom] = useState('');
  const [previewFor, setPreviewFor] = useState('');
  /** Set when "Review and send" opened the preview; the send button only shows for what was reviewed. */
  const [reviewedKey, setReviewedKey] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'delete' | 'preview' | 'test' | 'send'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [results, setResults] = useState<SendResult[] | null>(null);
  const searchSeq = useRef(0);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const draft = () => ({
    badge: form.badge,
    subject: form.subject,
    headline: form.headline,
    message: form.message,
    promoCode: form.promoCode || undefined,
    ctaLabel: form.ctaLabel || undefined,
  });

  useEffect(() => {
    apiRequest<{ templates: EmailTemplate[]; senders?: string[] }>('/api/admin/personal-emails/templates')
      .then((r) => {
        setTemplates(r.templates || []);
        if (r.senders?.length) setSenders(r.senders);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const seq = ++searchSeq.current;
    const t = setTimeout(() => {
      apiRequest<{ players: PlayerCheck[] }>(`/api/admin/personal-emails/players?q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (seq === searchSeq.current) setHits(r.players || []);
        })
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const pickTemplate = (id: string) => {
    setTemplateId(id);
    setResults(null);
    const t = templates.find((x) => x.id === id);
    if (!t) {
      setForm({ ...EMPTY });
      return;
    }
    setForm({
      name: t.name,
      badge: t.badge,
      subject: t.subject,
      headline: t.headline,
      message: t.message,
      promoCode: t.promoCode || '',
      ctaLabel: t.ctaLabel || '',
    });
  };

  const run = async <T,>(kind: typeof busy, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(kind);
    setMsg(null);
    try {
      return await fn();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Something went wrong.' });
      return undefined;
    } finally {
      setBusy('');
    }
  };

  const saveTemplate = (asNew: boolean) =>
    run('save', async () => {
      const r = await apiRequest<{ template: EmailTemplate; templates: EmailTemplate[] }>('/api/admin/personal-emails/templates', {
        method: 'POST',
        body: JSON.stringify({ ...draft(), name: form.name, id: asNew ? undefined : templateId || undefined }),
      });
      setTemplates(r.templates);
      setTemplateId(r.template.id);
      setMsg({ ok: true, text: `Template "${r.template.name}" saved.` });
    });

  const removeTemplate = () =>
    run('delete', async () => {
      const t = templates.find((x) => x.id === templateId);
      if (!t || !window.confirm(`Delete the template "${t.name}"?`)) return;
      const r = await apiRequest<{ templates: EmailTemplate[] }>(`/api/admin/personal-emails/templates/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
      });
      setTemplates(r.templates);
      setTemplateId('');
      setMsg({ ok: true, text: `Template "${t.name}" deleted.` });
    });

  const showPreview = (userId?: string, forReview = false) =>
    run('preview', async () => {
      const r = await apiRequest<{ subject: string; html: string; from: string }>('/api/admin/personal-emails/preview', {
        method: 'POST',
        body: JSON.stringify({ draft: draft(), userId, sender }),
      });
      setPreviewHtml(r.html);
      setPreviewSubject(r.subject);
      setPreviewFrom(r.from);
      setPreviewFor(userId || '');
      if (forReview) setReviewedKey(currentKey);
    });

  const sendTest = () =>
    run('test', async () => {
      const r = await apiRequest<{ status: string; error?: string }>('/api/admin/personal-emails/test', {
        method: 'POST',
        body: JSON.stringify({ draft: draft(), testTo: testTo.trim(), userId: previewFor || sendable[0]?.userId, sender }),
      });
      setMsg(
        r.status === 'sent'
          ? { ok: true, text: `Test sent to ${testTo.trim()}. No player got it.` }
          : r.status === 'queued_no_provider'
            ? { ok: false, text: 'No email provider is set up, so the test was only logged.' }
            : { ok: false, text: r.error || 'The test email failed.' }
      );
    });

  const sendable = chosen.filter((p) => p.canSend);
  const blocked = chosen.filter((p) => !p.canSend);
  const currentKey = JSON.stringify([form.badge, form.subject, form.headline, form.message, form.promoCode, form.ctaLabel, sender, chosen.map((p) => p.userId)]);
  const reviewing = reviewedKey !== '' && reviewedKey === currentKey && previewHtml !== '';

  const sendNow = () =>
    run('send', async () => {
      if (chosen.length === 0) throw new Error('Choose at least one player.');
      if (!reviewing) throw new Error('Review the email first. Something changed since the preview.');
      const r = await apiRequest<{
        results: SendResult[];
        summary: { sent: number; skipped: number; queuedNoProvider: number; failed: number };
        logs: EmailLogRecord[];
      }>('/api/admin/personal-emails/send', {
        method: 'POST',
        body: JSON.stringify({ draft: draft(), userIds: chosen.map((p) => p.userId), confirm: true, sender }),
      });
      setResults(r.results);
      setReviewedKey('');
      setPreviewHtml('');
      props.onLogs?.(r.logs || []);
      const s = r.summary;
      setMsg({
        ok: s.sent > 0 && s.failed === 0,
        text: `${s.sent} sent, ${s.skipped} skipped, ${s.failed} failed${s.queuedNoProvider ? `, ${s.queuedNoProvider} waiting for an email provider` : ''}.`,
      });
    });

  const add = (p: PlayerCheck) => {
    setChosen((c) => (c.some((x) => x.userId === p.userId) || c.length >= 50 ? c : [...c, p]));
    setQuery('');
    setHits([]);
  };

  const canSave = form.name.trim() && form.subject.trim() && form.headline.trim() && form.message.trim();
  const canSend = form.subject.trim() && form.headline.trim() && form.message.trim();
  const codes = useMemo(() => (props.cashCodes || []).filter((c) => c.enabled), [props.cashCodes]);

  return (
    <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Gift className="w-4 h-4 text-amber-500" />
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personal Offer Emails</h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Pick players, choose a template or write your own, preview it, then send. Use {'{username}'}, {'{site}'} and {'{code}'} to personalise.
          </p>
        </div>
      </div>

      {/* Template picker */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className={label}>Template</label>
          <select value={templateId} onChange={(e) => pickTemplate(e.target.value)} className={input}>
            <option value="">Custom email (blank)</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Template name (to save it)</label>
          <input className={input} maxLength={60} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Welcome back offer" />
        </div>
      </div>

      {/* Recipients */}
      <div>
        <label className={label}>Players ({chosen.length}/50)</label>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            className={`${input} pl-8`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by username, email or player ID"
          />
          {hits.length > 0 && (
            <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-night-950 shadow-xl">
              {hits.map((p) => (
                <button
                  type="button"
                  key={p.userId}
                  onClick={() => add(p)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-night-800 flex items-center justify-between gap-2"
                >
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-white">{p.username}</span>
                    <span className="ml-2 text-slate-500 truncate">{p.email}</span>
                  </span>
                  {!p.canSend && <span className="shrink-0 text-[10px] text-rose-500">{p.skipLabel}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        {chosen.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chosen.map((p) => (
              <span
                key={p.userId}
                title={p.canSend ? p.email : `Will be skipped: ${p.skipLabel}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ${
                  p.canSend
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {!p.canSend && <ShieldAlert className="w-3 h-3" />}
                {p.username}
                {!p.canSend && <span className="opacity-80">· {p.skipLabel}</span>}
                <button type="button" onClick={() => setChosen((c) => c.filter((x) => x.userId !== p.userId))} className="ml-0.5 cursor-pointer">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className={label}>Badge</label>
          <input className={input} maxLength={40} value={form.badge} onChange={(e) => set('badge', e.target.value)} placeholder="PERSONAL OFFER" />
        </div>
        <div>
          <label className={label}>Personal code (optional)</label>
          <div className="flex gap-1.5">
            <input
              className={`${input} font-mono uppercase`}
              maxLength={32}
              value={form.promoCode}
              onChange={(e) => set('promoCode', e.target.value.toUpperCase())}
              placeholder="VIP-ANA50"
            />
            {codes.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && set('promoCode', e.target.value)}
                className="bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-2 text-[11px] text-slate-700 dark:text-slate-200 max-w-[110px]"
              >
                <option value="">Pick code...</option>
                {codes.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.code} (${c.amountUsdt})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div>
          <label className={label}>Button text (optional)</label>
          <input className={input} maxLength={40} value={form.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} placeholder="Claim my bonus" />
        </div>
      </div>
      <div>
        <label className={label}>Send from</label>
        <select value={sender} onChange={(e) => setSender(e.target.value)} className={input}>
          {senders.map((a) => (
            <option key={a} value={a}>
              HourDrop &lt;{a}&gt;
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={label}>Subject line</label>
          <input className={input} maxLength={140} value={form.subject} onChange={(e) => set('subject', e.target.value)} placeholder="{username}, we saved something for you" />
        </div>
        <div>
          <label className={label}>Headline</label>
          <input className={input} maxLength={140} value={form.headline} onChange={(e) => set('headline', e.target.value)} placeholder="A welcome back gift, just for you" />
        </div>
      </div>
      <div>
        <label className={label}>Message (an empty line starts a new paragraph)</label>
        <textarea
          className={`${input} min-h-[120px]`}
          maxLength={3000}
          value={form.message}
          onChange={(e) => set('message', e.target.value)}
          placeholder="Hi {username}, we have a personal offer for you..."
        />
      </div>

      <div className="text-[11px] text-slate-600 dark:text-slate-400 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2">
        Every email has an unsubscribe link. Players who unsubscribed, are on self-exclusion or a break, are suspended, or have no email are skipped automatically.
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!canSend || busy !== ''}
          onClick={() => void showPreview(sendable[0]?.userId)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50"
        >
          <Eye className="w-3.5 h-3.5" /> {busy === 'preview' ? 'Building...' : 'Preview'}
        </button>
        <button
          type="button"
          disabled={!canSave || busy !== ''}
          onClick={() => void saveTemplate(false)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" /> {templateId ? 'Update template' : 'Save as template'}
        </button>
        {templateId && (
          <>
            <button
              type="button"
              disabled={!canSave || busy !== ''}
              onClick={() => void saveTemplate(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save as new
            </button>
            <button
              type="button"
              disabled={busy !== ''}
              onClick={() => void removeTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-400/50 text-xs font-semibold text-rose-600 dark:text-rose-300 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete template
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
        <div>
          <label className={label}>Send a test to (your own address)</label>
          <input className={input} type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" />
        </div>
        <button
          type="button"
          disabled={!canSend || !testTo.trim() || busy !== ''}
          onClick={() => void sendTest()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-amber-400/60 text-amber-700 dark:text-amber-300 font-bold text-xs cursor-pointer disabled:opacity-50"
        >
          <Mail className="w-3.5 h-3.5" /> {busy === 'test' ? 'Sending...' : 'Send test'}
        </button>
      </div>

      {!reviewing && (
        <button
          type="button"
          disabled={!canSend || sendable.length === 0 || busy !== ''}
          onClick={() => void showPreview(sendable[0]?.userId, true)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
        >
          <Eye className="w-3.5 h-3.5" />
          {`Review and send to ${sendable.length} player${sendable.length === 1 ? '' : 's'}`}
          {blocked.length > 0 && <span className="font-normal">({blocked.length} skipped)</span>}
        </button>
      )}

      {msg && (
        <div
          className={`text-xs px-3 py-2 rounded-lg border ${
            msg.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {results && (
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-night-950 text-slate-500">
              <tr>
                <th className="text-left px-3 py-2">Player</th>
                <th className="text-left px-3 py-2">Result</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.userId} className="border-t border-slate-200 dark:border-slate-800">
                  <td className="px-3 py-2 text-slate-900 dark:text-white">
                    {r.username} <span className="text-slate-500">{r.email}</span>
                  </td>
                  <td
                    className={`px-3 py-2 ${
                      r.status === 'sent' ? 'text-emerald-600 dark:text-emerald-300' : r.status === 'skipped' ? 'text-rose-600 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {r.status === 'sent'
                      ? 'Sent'
                      : r.status === 'skipped'
                        ? `Skipped: ${r.skipLabel}`
                        : r.status === 'queued_no_provider'
                          ? 'Not sent: no email provider'
                          : `Failed${r.error ? `: ${r.error}` : ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewHtml && (
        <div className={`space-y-2 rounded-xl ${reviewing ? 'border-2 border-amber-400/70 p-3' : ''}`}>
          {reviewing && (
            <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Final check: this is exactly what each player gets, with their own name filled in.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="truncate">
              From: <span className="font-semibold text-slate-900 dark:text-white">{previewFrom}</span>
            </div>
            <div className="truncate">
              Subject: <span className="font-semibold text-slate-900 dark:text-white">{previewSubject}</span>
            </div>
            <div className="flex items-center gap-1.5">
              Showing it as:
              {sendable.length > 0 ? (
                <select
                  value={previewFor}
                  onChange={(e) => void showPreview(e.target.value, reviewing)}
                  className="bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-900 dark:text-white"
                >
                  {sendable.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.username} ({p.email})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-semibold text-slate-900 dark:text-white">a sample player</span>
              )}
            </div>
            {reviewing && (
              <div>
                Goes to <span className="font-semibold text-slate-900 dark:text-white">{sendable.length}</span> player(s)
                {blocked.length > 0 && <>, skipping {blocked.map((p) => `${p.username} (${p.skipLabel})`).join(', ')}</>}
              </div>
            )}
          </div>
          <iframe title="Email preview" sandbox="" srcDoc={previewHtml} className="w-full h-[640px] rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0D0407]" />
          <div className="flex flex-wrap gap-2">
            {reviewing ? (
              <>
                <button
                  type="button"
                  disabled={busy !== '' || sendable.length === 0}
                  onClick={() => void sendNow()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {busy === 'send' ? 'Sending...' : `Confirm and send to ${sendable.length} player${sendable.length === 1 ? '' : 's'}`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReviewedKey('');
                    setPreviewHtml('');
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Back to edit
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setPreviewHtml('')} className="text-[11px] text-slate-500 cursor-pointer">
                Close preview
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
