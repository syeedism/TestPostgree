import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

const UNITS = { minutes: 1, hours: 60, days: 1440 } as const;

/** Admin controls for the countdown on one player's home page. */
export function AdminPlayerTimer({ userId }: { userId: string }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<keyof typeof UNITS>('hours');
  const [current, setCurrent] = useState<{ title: string; message: string; endsAt: number } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const url = `/api/admin/users/${userId}/timer`;

  useEffect(() => {
    apiRequest<{ timer: typeof current }>(url)
      .then((r) => setCurrent(r.timer))
      .catch((e) => setNote(e instanceof Error ? e.message : 'Could not load the timer.'));
  }, [url]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setNote('');
    try {
      await work();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Timer change failed.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    const r = await apiRequest<{ timer: NonNullable<typeof current> }>(url, {
      method: 'POST',
      body: JSON.stringify({ title, message, minutes: Number(amount) * UNITS[unit] }),
    });
    setCurrent(r.timer);
    setNote('Timer is on their home page.');
  });

  const remove = () => run(async () => {
    await apiRequest(url, { method: 'DELETE' });
    setCurrent(null);
    setNote('Timer removed.');
  });

  const field = 'w-full bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-white';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
      <span className="block text-slate-600 dark:text-slate-400">Home page timer</span>
      {current && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 break-words">
          Now: {current.title}: {current.message} (ends {new Date(current.endsAt).toLocaleString()})
        </p>
      )}
      <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="Title (optional)" />
      <textarea className={field} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={2} placeholder="Notice the player will read" />
      <div className="flex gap-2">
        <input className={`${field} flex-1 min-w-0 font-mono`} type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Time" />
        <select className={`${field} !w-auto`} value={unit} onChange={(e) => setUnit(e.target.value as keyof typeof UNITS)}>
          <option value="minutes">minutes</option>
          <option value="hours">hours</option>
          <option value="days">days</option>
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy || !message.trim() || !Number(amount)} onClick={() => void save()} className="px-3 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50">
          Set timer
        </button>
        {current && (
          <button type="button" disabled={busy} onClick={() => void remove()} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold cursor-pointer disabled:opacity-50">
            Remove timer
          </button>
        )}
      </div>
      {note && <p className="text-[11px] text-slate-500">{note}</p>}
    </div>
  );
}
