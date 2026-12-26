import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';
import { AddressVerification } from './AddressVerification';
import { PhotoPicker } from './PhotoPicker';
import { KycReasons } from './KycReasons';
import { AegtBadge } from './AegtBadge';

const KYC_ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function readKycDocument(file: File): Promise<string> {
  if (!KYC_ACCEPTED_TYPES.has(file.type)) {
    throw new Error('KYC documents must be PNG, JPEG, or WebP images.');
  }
  if (file.size > 2.5 * 1024 * 1024) {
    throw new Error('Each KYC image must be no larger than 2.5 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected KYC image.'));
    reader.readAsDataURL(file);
  });
}

let pendingOpen = false;
/** Opens the verification popup from anywhere, even before it has mounted. */
export function openKyc() {
  pendingOpen = true;
  window.dispatchEvent(new Event('open-kyc'));
}

function IdentityForm({ user, onUserUpdate }: { user: ClientUser; onUserUpdate: (user: ClientUser) => void }) {
  const [kycFullName, setKycFullName] = useState(user?.kyc.fullName || '');
  const [kycCountry, setKycCountry] = useState(user?.kyc.country || '');
  const [kycDateOfBirth, setKycDateOfBirth] = useState(user?.kyc.dateOfBirth || '');
  const [kycDocumentType, setKycDocumentType] = useState<'passport' | 'national_id' | 'drivers_license'>('passport');
  const [kycDocumentNumber, setKycDocumentNumber] = useState('');
  const [kycFrontFile, setKycFrontFile] = useState<File | null>(null);
  const [kycBackFile, setKycBackFile] = useState<File | null>(null);
  const [kycAttested, setKycAttested] = useState(false);
  const [kycSaving, setKycSaving] = useState(false);
  const [kycMessage, setKycMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  // The automatic check takes a minute or two, so ask a few times while the popup is open.
  useEffect(() => {
    setChecks([]);
    if (user.kyc.status !== 'pending') return;
    let left = 16;
    const ask = () => apiRequest<{ status: ClientUser['kyc']['status']; checks: string[] }>('/api/kyc/check-result')
      .then((r) => {
        setChecks(r.checks);
        if (r.status !== user.kyc.status) onUserUpdate({ ...user, kyc: { ...user.kyc, status: r.status } });
        if (r.checks.length) left = 0;
      })
      .catch(() => {});
    void ask();
    const timer = window.setInterval(() => (left-- > 0 ? void ask() : window.clearInterval(timer)), 10_000);
    return () => window.clearInterval(timer);
  }, [user.kyc.status, user.kyc.submittedAt]);
  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycMessage(null);
    setKycSaving(true);
    try {
      if (!kycFrontFile) {
        throw new Error('Choose the front-side image of your identity document.');
      }
      if (kycDocumentType !== 'passport' && !kycBackFile) {
        throw new Error('Choose the back-side image of your identity document.');
      }
      const frontDocumentDataUrl = await readKycDocument(kycFrontFile);
      const backDocumentDataUrl = kycBackFile ? await readKycDocument(kycBackFile) : undefined;
      const res = await apiRequest<{ user: ClientUser }>('/api/kyc/submit', {
        method: 'POST',
        body: JSON.stringify({
          fullName: kycFullName,
          country: kycCountry,
          dateOfBirth: kycDateOfBirth,
          documentType: kycDocumentType,
          documentNumber: kycDocumentNumber,
          frontDocumentDataUrl,
          backDocumentDataUrl,
          attestationConfirmed: kycAttested,
        }),
      });
      onUserUpdate(res.user);
      setKycFrontFile(null);
      setKycBackFile(null);
      setKycDocumentNumber('');
      setKycAttested(false);
      setKycMessage({ ok: true, text: 'Documents submitted securely. Your KYC is now awaiting admin review.' });
    } catch (err) {
      setKycMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit KYC documents.',
      });
    } finally {
      setKycSaving(false);
    }
  };

  return (
    <>
      {/* KYC Submission */}
      <div id="identity-verification" className="scroll-mt-24 bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Identity Verification (KYC)</h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                Identity documents are encrypted. They are checked by AEGT, our verification service, and by our admins.
              </p>
            </div>
          </div>
          <span className={`text-[11px] font-semibold uppercase px-2.5 py-1 rounded-md border ${
            user.kyc.status === 'verified'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : user.kyc.status === 'pending'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : user.kyc.status === 'rejected'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-stone-100 dark:bg-night-950 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
          }`}>
            {user.kyc.status}
          </span>
        </div>

        {user.kyc.status === 'pending' && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            Your documents are awaiting manual admin review.
          </p>
        )}
        {user.kyc.status === 'pending' && <KycReasons checks={checks} />}
        {user.kyc.status === 'verified' && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
            Your identity has been verified.
          </p>
        )}
        {user.kyc.status === 'rejected' && user.kyc.rejectionReason && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
            Review note: {user.kyc.rejectionReason}
          </p>
        )}
        {(user.kyc.status === 'unverified' || user.kyc.status === 'rejected') && (
          <form onSubmit={(e) => void handleSubmitKyc(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Full legal name
                <span className="block text-[11px] text-amber-700 dark:text-amber-300">Type it exactly as printed on your ID.</span>
                <input
                  required
                  maxLength={100}
                  value={kycFullName}
                  onChange={(e) => setKycFullName(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Country of residence
                <input
                  required
                  maxLength={64}
                  value={kycCountry}
                  onChange={(e) => setKycCountry(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Date of birth
                <input
                  required
                  type="date"
                  value={kycDateOfBirth}
                  onChange={(e) => setKycDateOfBirth(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Document type
                <select
                  value={kycDocumentType}
                  onChange={(e) => setKycDocumentType(e.target.value as typeof kycDocumentType)}
                  className="mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="passport">Passport</option>
                  <option value="national_id">National ID</option>
                  <option value="drivers_license">Driver license</option>
                </select>
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300 sm:col-span-2">
                Document number
                <input
                  required
                  maxLength={20}
                  value={kycDocumentNumber}
                  onChange={(e) => setKycDocumentNumber(e.target.value)}
                  autoComplete="off"
                  className="mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <PhotoPicker label="Front of document" file={kycFrontFile} onPick={setKycFrontFile} />
              {kycDocumentType !== 'passport' && (
                <PhotoPicker label="Back of document (required)" file={kycBackFile} onPick={setKycBackFile} />
              )}
            </div>
            <label className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={kycAttested}
                onChange={(e) => setKycAttested(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              I confirm these details and identity documents belong to me and are accurate. I agree that AEGT, our verification service, checks them, including with AI.
            </label>
            {kycMessage && (
              <div className={`text-xs rounded-lg px-3 py-2 border ${kycMessage.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'}`}>
                {kycMessage.text}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={kycSaving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {kycSaving ? 'Uploading securely...' : 'Submit for Review'}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

/** Verification (Level 1 identity, Level 2 address) as a popup, like the deposit and withdraw one. */
export function KycModal({ user, onUserUpdate }: { user: ClientUser; onUserUpdate: (user: ClientUser) => void }) {
  const [open, setOpen] = useState(() => pendingOpen);
  const close = useCallback(() => {
    pendingOpen = false;
    setOpen(false);
  }, []);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('open-kyc', on);
    if (pendingOpen) setOpen(true);
    return () => window.removeEventListener('open-kyc', on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 backdrop-blur-sm sm:items-center sm:p-4 animate-backdrop-fade"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="kyc-modal-title"
        className="wallet-themed-surface flex max-h-[94dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:max-h-[92dvh] sm:rounded-3xl animate-wallet-detail-in"
      >
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent px-4 py-4 dark:border-white/[0.08] sm:px-6">
          <h2 id="kyc-modal-title" className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-5 w-5 text-emerald-500" /> Verification
          </h2>
          <button type="button" onClick={close} aria-label="Close verification" className="rounded-full p-2 text-slate-500 hover:bg-slate-500/10 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <AegtBadge />
          <IdentityForm user={user} onUserUpdate={onUserUpdate} />
          {/* Reloads when Level 1 changes. */}
          <AddressVerification key={user.kyc.status} />
        </div>
      </section>
    </div>,
    document.body
  );
}
