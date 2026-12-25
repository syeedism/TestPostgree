import { useState } from 'react';
import { apiRequest } from '../lib/api';

interface Candidate {
  username: string;
  email: string;
  verdict: string;
  score: number;
  suspended: boolean;
  depositedUsd: number;
  countries: string[];
  evidence: string[];
}
interface Cluster {
  confidence: string;
  members: { username?: string; id?: string; depositedUsd?: number; suspended?: boolean }[];
  why: string[];
}

const LABEL: Record<string, string> = { very_likely: 'Very likely', likely: 'Likely', possible: 'Possible', weak: 'Weak' };
const TONE: Record<string, string> = { very_likely: 'text-rose-500', likely: 'text-amber-500', possible: 'text-sky-500', weak: 'text-slate-500' };

export default function AdminMultiFinder() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<{ user: string; countries: string[]; candidates: Candidate[] } | null>(null);
  const [groups, setGroups] = useState<Cluster[] | null>(null);

  const run = async (user: string) => {
    setBusy(true);
    setError('');
    setFound(null);
    setGroups(null);
    try {
      const res = await apiRequest<{ report?: { user: string; countries: string[]; candidates: Candidate[] }; sweep?: { clusters: Cluster[] } }>(
        `/api/admin/multi-finder?user=${encodeURIComponent(user)}`
      );
      if (res.report) setFound(res.report);
      if (res.sweep) setGroups(res.sweep.clusters);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The check failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-slate-900 dark:text-white">
      <h4 className="text-sm font-bold">Multiple Account Finder</h4>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(name.trim()); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Username or email"
          className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs" />
        <button type="submit" disabled={busy || !name.trim()} className="rounded-lg bg-emerald-500 text-slate-950 font-bold px-3 text-xs">Check</button>
      </form>
      <button type="button" disabled={busy} onClick={() => void run('')} className="w-full rounded-lg border border-emerald-500 text-emerald-500 font-bold py-1.5 text-xs">
        {busy ? 'Checking…' : 'Scan the whole site'}
      </button>
      {error && <p className="text-xs text-rose-500">{error}</p>}
      {found && <p className="text-xs">{found.user}: country {found.countries.join(', ') || 'not seen yet'}</p>}
      {found && (found.candidates.length === 0
        ? <p className="text-xs">No linked accounts found for {found.user}.</p>
        : found.candidates.map((c) => (
          <div key={c.username} className="text-xs border-t border-slate-200 dark:border-slate-800 pt-2">
            <p className="font-bold">
              {c.username} <span className={TONE[c.verdict]}>· {LABEL[c.verdict]}</span>{c.suspended ? ' · suspended' : ''}
            </p>
            <p className="text-slate-500">{c.email} · deposited ${c.depositedUsd} · country {c.countries.join(', ') || 'not seen yet'}</p>
            {c.evidence.map((e) => <p key={e}>• {e}</p>)}
          </div>
        )))}
      {groups && (groups.length === 0
        ? <p className="text-xs">No suspicious groups found.</p>
        : groups.map((g, i) => (
          <div key={i} className="text-xs border-t border-slate-200 dark:border-slate-800 pt-2">
            <p className={`font-bold ${TONE[g.confidence]}`}>{LABEL[g.confidence]} · {g.members.length} accounts</p>
            <p>{g.members.map((m) => m.username || m.id).join(', ')}</p>
            {g.why.map((w) => <p key={w} className="text-slate-500">• {w}</p>)}
          </div>
        )))}
      <p className="text-[11px] text-slate-500">These are clues, not proof. Check before you suspend or reject.</p>
    </div>
  );
}
