import { useState } from 'react';
import { apiRequest } from '../lib/api';
import { buildZip, type ZipEntry } from '../lib/zip';

interface KycUser {
  id: string;
  username: string;
  [detail: string]: unknown;
}

interface KycDocument {
  mimeType: string;
  dataUrl: string;
}

function fromDataUrl(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

const safeName = (text: string) => text.replace(/[^A-Za-z0-9_-]+/g, '_');

/** Downloads every stored KYC document as one ZIP, built in the browser one user at a time. */
export function AdminKycExport() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const download = async () => {
    setBusy(true);
    setMessage('Preparing…');
    try {
      const { users } = await apiRequest<{ users: KycUser[] }>('/api/admin/kyc-documents');
      const entries: ZipEntry[] = [];
      const failed: string[] = [];
      for (const [i, user] of users.entries()) {
        setMessage(`Downloading ${i + 1} of ${users.length}…`);
        const folder = `${safeName(user.username)}_${safeName(user.id)}`;
        try {
          const docs = await apiRequest<{ front: KycDocument; back: KycDocument | null }>(
            `/api/admin/users/${user.id}/kyc-documents`
          );
          for (const [side, doc] of [['front', docs.front], ['back', docs.back]] as const) {
            if (!doc) continue;
            const ext = safeName(doc.mimeType.split('/')[1] || 'bin');
            entries.push({ name: `${folder}/${side}.${ext}`, data: fromDataUrl(doc.dataUrl) });
          }
          entries.push({
            name: `${folder}/details.json`,
            data: new TextEncoder().encode(JSON.stringify(user, null, 2)),
          });
        } catch {
          failed.push(`${user.username} (${user.id})`);
        }
      }
      if (entries.length === 0) {
        setMessage(failed.length ? `All ${failed.length} failed to load.` : 'No documents stored.');
        return;
      }
      const url = URL.createObjectURL(new Blob(buildZip(entries) as BlobPart[], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `kyc-documents-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage(
        failed.length
          ? `Saved ${users.length - failed.length} of ${users.length}. NOT included: ${failed.join(', ')}`
          : `Saved all ${users.length} users. Open the ZIP and check it.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void download()}
        className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#11100E] border border-emerald-500/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 cursor-pointer disabled:opacity-45"
      >
        Download KYC ZIP
      </button>
      {message && <span className="text-[11px] text-slate-600 dark:text-slate-400">{message}</span>}
    </span>
  );
}
