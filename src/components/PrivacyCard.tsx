import { useEffect, useState } from 'react';
import { EyeOff } from 'lucide-react';
import { apiRequest } from '../lib/api';

type Privacy = { incognito: boolean; hideTips: boolean; allowRequests: boolean; messages: 'friends' | 'none' };

export function PrivacyCard() {
  const [value, setValue] = useState<Privacy | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<Privacy>('/api/social/privacy').then(setValue, () => setError('Could not load your privacy settings.'));
  }, []);

  const change = async (patch: Partial<Privacy>) => {
    const before = value!;
    const next = { ...before, ...patch };
    setValue(next);
    setError('');
    try {
      await apiRequest('/api/social/privacy', { method: 'POST', body: JSON.stringify(next) });
    } catch (err) {
      setValue(before);
      setError(err instanceof Error ? err.message : 'Could not save.');
    }
  };

  const options: { key: 'incognito' | 'hideTips' | 'allowRequests'; title: string; text: string }[] = [
    { key: 'incognito', title: 'Incognito mode', text: 'Other players cannot see your stats or tip you from your profile.' },
    { key: 'hideTips', title: 'Hide my tips', text: 'Tips you send or receive are not announced in public chat.' },
    { key: 'allowRequests', title: 'Receive friend requests', text: 'Turn off to stop new friend requests.' },
  ];
  return (
    <div className="bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-3" data-testid="privacy-card">
      <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-white">
        <EyeOff className="w-4 h-4" /> Privacy
      </h3>
      {options.map((o) => (
        <label key={o.key} className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" className="mt-1" disabled={!value} checked={value?.[o.key] ?? false} onChange={(e) => void change({ [o.key]: e.target.checked })} />
          <span>
            <span className="block text-sm font-semibold text-stone-900 dark:text-white">{o.title}</span>
            <span className="block text-xs text-stone-600 dark:text-stone-400">{o.text}</span>
          </span>
        </label>
      ))}
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-semibold text-stone-900 dark:text-white">Who can message me privately</span>
          <span className="block text-xs text-stone-600 dark:text-stone-400">Admin and support can always message you.</span>
        </span>
        <select disabled={!value} value={value?.messages ?? 'friends'} onChange={(e) => void change({ messages: e.target.value as Privacy['messages'] })} className="rounded-lg border border-stone-300 dark:border-[var(--hd-line)] bg-white dark:bg-night-950 px-2 py-1.5 text-xs text-stone-900 dark:text-white">
          <option value="friends">Friends only</option>
          <option value="none">No one</option>
        </select>
      </label>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
