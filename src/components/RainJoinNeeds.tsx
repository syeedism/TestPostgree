import { useEffect, useState } from 'react';
import { Check, Save, X } from 'lucide-react';
import {
  loadRainRulesForAdmin,
  saveRainRule,
  type RainJoinProgress,
  type RainJoinRule,
  type RainKind,
} from '../lib/rainRules';

const fmtHave = (key: string, n: number) => (key === 'chat' ? String(n) : `$${n.toFixed(2)}`);
const fmtNeed = (key: string, n: number) => (key === 'chat' ? String(n) : `$${n.toLocaleString()}`);

/** The admin's extra join rules for one rain, as a checklist with the player's own progress. */
export function RainJoinNeeds({ progress }: { progress?: RainJoinProgress }) {
  if (!progress?.active) return null;
  return (
    <div
      className={`rounded-lg border px-2.5 py-2 space-y-1 ${
        progress.ok
          ? 'border-emerald-500/35 bg-emerald-500/5'
          : 'border-amber-500/40 bg-amber-500/5'
      }`}
      data-testid={`rain-needs-${progress.kind}`}
    >
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        {progress.ok ? 'You meet the join rules' : 'To join this rain'}
      </div>
      {progress.needs.map((n) => (
        <div key={n.key} className="flex items-center gap-1.5 text-[11px]">
          {n.ok ? (
            <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <X className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span className={`min-w-0 flex-1 ${n.ok ? 'text-slate-600 dark:text-slate-300' : 'text-slate-900 dark:text-white'}`}>{n.label}</span>
          <span className={`shrink-0 font-mono tabular-nums ${n.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
            {fmtHave(n.key, Math.min(n.have, n.need))}/{fmtNeed(n.key, n.need)}
          </span>
        </div>
      ))}
    </div>
  );
}

const KIND_LABEL: Record<RainKind, string> = { balance: 'Balance Rain', wager: 'Wager Rain', admin: 'Admin Rain' };
const field = 'w-full bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white';
const lab = 'block text-[11px] text-slate-600 dark:text-slate-400 mb-1';

/** Admin console card: chat activity, deposit and wager a player needs to join each rain, over a chosen period. */
export function AdminRainJoinRules({ initialKind = 'balance' }: { initialKind?: RainKind }) {
  const [kind, setKind] = useState<RainKind>(initialKind);
  const [rules, setRules] = useState<Record<RainKind, RainJoinRule> | null>(null);
  const [limits, setLimits] = useState({ maxChatHours: 720, maxWagerDays: 30 });
  const [draft, setDraft] = useState<RainJoinRule | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    loadRainRulesForAdmin()
      .then((r) => {
        setRules(r.rules);
        setLimits(r.limits);
      })
      .catch(() => setNote('Could not load the join rules.'));
  }, []);
  useEffect(() => {
    if (rules) setDraft({ ...rules[kind] });
    setNote('');
  }, [rules, kind]);

  const num = (k: keyof RainJoinRule) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => (d ? { ...d, [k]: e.target.value === '' ? 0 : Number(e.target.value) } : d));

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setNote('');
    try {
      const next = await saveRainRule(kind, draft);
      setRules(next);
      setNote(`Saved. ${KIND_LABEL[kind]} uses these rules from the next join.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const summary = (r: RainJoinRule) =>
    [
      r.minChatMessages > 0 ? `${r.minChatMessages} chat messages in ${r.chatHours}h` : '',
      r.minDepositUsd > 0 ? `$${r.minDepositUsd} deposited ${r.depositDays > 0 ? `in ${r.depositDays}d` : 'in total'}` : '',
      r.minWagerUsd > 0 ? `$${r.minWagerUsd} wagered in ${r.wagerDays}d` : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'No extra rules';

  return (
    <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-4" data-testid="admin-rain-join-rules">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Rain join rules</h3>
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          Extra rules on top of each rain's own settings. Players who don't meet them can't join and see what they're missing. 0 turns a rule off. Rain bypass players skip them.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="tablist">
        {(['balance', 'wager', 'admin'] as RainKind[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`min-w-0 rounded-lg border px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${
              kind === k
                ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {KIND_LABEL[k]}
            {rules && <span className="block text-[9.5px] font-normal opacity-80 truncate">{summary(rules[k])}</span>}
          </button>
        ))}
      </div>
      {draft && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={lab} htmlFor="rr-chat">Min chat messages</label>
            <input id="rr-chat" type="number" min={0} max={10000} value={draft.minChatMessages} onChange={num('minChatMessages')} className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="rr-chat-h">Counted over (hours, max {limits.maxChatHours})</label>
            <input id="rr-chat-h" type="number" min={1} max={limits.maxChatHours} value={draft.chatHours} onChange={num('chatHours')} className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="rr-dep">Min deposit ($)</label>
            <input id="rr-dep" type="number" min={0} step={1} value={draft.minDepositUsd} onChange={num('minDepositUsd')} className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="rr-dep-d">Counted over (days, 0 = all time)</label>
            <input id="rr-dep-d" type="number" min={0} max={365} value={draft.depositDays} onChange={num('depositDays')} className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="rr-wag">Min wager ($)</label>
            <input id="rr-wag" type="number" min={0} step={1} value={draft.minWagerUsd} onChange={num('minWagerUsd')} className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="rr-wag-d">Counted over (days, max {limits.maxWagerDays})</label>
            <input id="rr-wag-d" type="number" min={1} max={limits.maxWagerDays} value={draft.wagerDays} onChange={num('wagerDays')} className={field} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-slate-600 dark:text-slate-400">{draft ? `${KIND_LABEL[kind]}: ${summary(draft)}` : 'Loading…'}</p>
        <button
          type="button"
          disabled={busy || !draft}
          onClick={() => void save()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
          data-testid="admin-rain-rules-save"
        >
          <Save className="w-3.5 h-3.5" />
          Save {KIND_LABEL[kind]} rules
        </button>
      </div>
      {note && <p className="text-[11px] text-slate-700 dark:text-slate-300">{note}</p>}
    </div>
  );
}
