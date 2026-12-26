import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { AdminAddressReview } from './AdminAddressReview';

interface Person { id: string; username: string; fullName?: string; country?: string; dateOfBirth?: string; documentType?: string; documentNumberMasked?: string; status: string }
interface Docs { warnings?: string[]; front: { dataUrl: string } | null; back: { dataUrl: string } | null }

const btn = 'px-3 py-1.5 rounded-lg border border-stone-500/40 text-xs font-semibold cursor-pointer disabled:opacity-40';

/** Every verification waiting for the admin, in one place: identity first, then proof of address. */
export function AdminKycTab({ onChanged }: { onChanged: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [docs, setDocs] = useState<Record<string, Docs>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => apiRequest<{ users: Person[] }>('/api/admin/kyc-documents')
    .then((r) => setPeople(r.users.filter((u) => u.status === 'pending')))
    .catch(() => setError('Could not load identity checks.')), []);
  useEffect(() => { void load(); }, [load]);

  const view = async (id: string) => {
    setError('');
    setBusy(id);
    try {
      const loaded = await apiRequest<Docs>(`/api/admin/users/${id}/kyc-documents`);
      setDocs((d) => ({ ...d, [id]: loaded }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the documents.');
    } finally {
      setBusy('');
    }
  };

  const decide = async (person: Person, status: 'verified' | 'rejected') => {
    const reason = status === 'rejected' ? window.prompt('Why is it rejected?') : 'Documents checked';
    if (reason === null) return;
    if (status === 'verified' && !window.confirm(`Verify ${person.username}?`)) return;
    setError('');
    setBusy(person.id);
    try {
      await apiRequest(`/api/admin/users/${person.id}/kyc`, { method: 'POST', body: JSON.stringify({ status, reason }) });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy('');
      void load();
    }
  };

  return (
    <div className="space-y-3 text-slate-900 dark:text-white">
      {error && <p className="text-xs text-rose-500">{error}</p>}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-night-900 p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold">Level 1 identity checks ({people?.length ?? '…'})</h3>
          <button type="button" className={btn} onClick={() => void load()}>Refresh</button>
        </div>
        {people?.length === 0 && <p className="text-xs opacity-70">No identity checks are waiting.</p>}
        {people?.map((p) => {
          const d = docs[p.id];
          return (
            <div key={p.id} className="text-xs space-y-2 border-t border-stone-500/20 pt-2">
              <p><strong>{p.username}</strong> · {p.fullName} · {p.country}</p>
              <p className="opacity-70">{p.documentType?.replace(/_/g, ' ')} {p.documentNumberMasked} · born {p.dateOfBirth}</p>
              {d?.warnings?.map((w) => <p key={w} className="text-amber-600 dark:text-amber-300">⚠ {w}</p>)}
              {d?.front && (
                <div className="flex flex-wrap gap-2">
                  <img src={d.front.dataUrl} alt="ID front" className="max-h-72 rounded-lg" />
                  {d.back && <img src={d.back.dataUrl} alt="ID back" className="max-h-72 rounded-lg" />}
                </div>
              )}
              {d && !d.front && <p>The documents are held by AEGT. <a href="https://aegtverify.vercel.app/admin/kyc" target="_blank" rel="noreferrer" className="underline">Open them in AEGT admin</a></p>}
              <div className="flex gap-2">
                <button type="button" className={btn} disabled={busy === p.id} onClick={() => void view(p.id)}>View documents</button>
                <button type="button" className={btn} disabled={!d || busy === p.id} onClick={() => void decide(p, 'verified')}>Approve</button>
                <button type="button" className={btn} disabled={busy === p.id} onClick={() => void decide(p, 'rejected')}>Reject</button>
              </div>
            </div>
          );
        })}
      </div>
      <AdminAddressReview />
    </div>
  );
}
