import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { linkEmailPasswordToCurrentUser } from '../lib/firebase';
import type { ClientUser } from '../types';

/** Change the password, or set the first one on a Google account. Shown on the Security page. */
export function PasswordCard({ user, onUserUpdate }: { user: ClientUser; onUserUpdate: (u: ClientUser) => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    setPasswordSaving(true);
    try {
      const settingFirst = user.authMethod === 'google' && !user.hasPassword;
      if (settingFirst) {
        await apiRequest('/api/auth/password/set', { method: 'POST', body: JSON.stringify({ newPassword }) });
        void linkEmailPasswordToCurrentUser(user.email, newPassword);
        onUserUpdate({ ...user, hasPassword: true });
      } else {
        await apiRequest('/api/auth/password/change', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage({ ok: true, text: settingFirst ? 'Password set. You can now log in with your email and password.' : 'Password changed successfully.' });
    } catch (err) {
      setPasswordMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to change password.',
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
      <div className="bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <LockKeyhole className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Password</h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
              {user.authMethod === 'google' && !user.hasPassword
                ? 'You signed up with Google. Set a password so you can also log in with your email and password (for example in the Android app).'
                : 'Confirm your current password before choosing a new one.'}
            </p>
          </div>
        </div>
        {(user.authMethod === 'local' || (user.authMethod === 'google' && !user.isAdmin)) && (
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(user.authMethod === 'local' || user.hasPassword) && (
              <input
                type="password"
                required
                autoComplete="current-password"
                minLength={8}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                className="w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
              )}
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                aria-label="New password"
                className="w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                aria-label="Confirm new password"
                className="w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            {passwordMessage && (
              <div className={`text-xs rounded-lg px-3 py-2 border ${passwordMessage.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'}`}>
                {passwordMessage.text}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordSaving}
                className="px-4 py-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {passwordSaving ? 'Saving...' : user.authMethod === 'google' && !user.hasPassword ? 'Set Password' : 'Change Password'}
              </button>
            </div>
          </form>
        )}
      </div>
  );
}
