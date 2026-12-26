import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { PhotoPicker } from "./PhotoPicker";
import { KycReasons } from "./KycReasons";

interface Summary { level1: boolean; status: "unverified" | "pending" | "verified" | "rejected"; reason: string | null; checks?: string[] }

const field = "mt-1 w-full bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400";
const label = "text-xs text-stone-700 dark:text-stone-300";

/** Level 2 verification: proof of address. */
export function AddressVerification() {
  const [info, setInfo] = useState<Summary | null>(null);
  const [form, setForm] = useState({ address: "", city: "", postcode: "", country: "", docType: "utility_bill", issuedOn: "" });
  const [file, setFile] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<Summary>("/api/kyc/address").then(setInfo).catch(() => setInfo(null));
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Choose a photo of your document.");
    if (!selfie) return setError("Add a selfie with your face clearly visible.");
    setBusy(true);
    setError("");
    try {
      const read = (f: File) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the photo."));
        reader.readAsDataURL(f);
      });
      const [documentDataUrl, selfieDataUrl] = await Promise.all([read(file), read(selfie)]);
      setInfo(await apiRequest<Summary>("/api/kyc/address", { method: "POST", body: JSON.stringify({ ...form, documentDataUrl, selfieDataUrl, attestationConfirmed: attested }) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the document.");
    } finally {
      setBusy(false);
    }
  };

  if (!info) return null;
  return (
    <div className="bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Level 2: Proof of address</h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">A utility bill, bank statement or government letter from the last 3 months, showing your name and address.</p>
        </div>
        <span className="text-[11px] font-semibold uppercase px-2.5 py-1 rounded-md border border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300">{info.status}</span>
      </div>
      {info.status === "pending" && <p className="text-xs text-amber-700 dark:text-amber-300">Your document is awaiting review.</p>}
      {info.status === "pending" && <KycReasons checks={info.checks} />}
      {info.status === "verified" && <p className="text-xs text-emerald-700 dark:text-emerald-300">Your address has been verified.</p>}
      {info.status === "rejected" && info.reason && <p className="text-xs text-rose-700 dark:text-rose-300">Review note: {info.reason}</p>}
      {!info.level1 ? (
        <p className="text-xs text-stone-600 dark:text-stone-400">Finish Level 1 (identity) first.</p>
      ) : (info.status === "unverified" || info.status === "rejected") && (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={`${label} sm:col-span-2`}>Street address<input required maxLength={160} value={form.address} onChange={set("address")} className={field} /></label>
            <label className={label}>City<input required maxLength={64} value={form.city} onChange={set("city")} className={field} /></label>
            <label className={label}>Postcode<input maxLength={20} value={form.postcode} onChange={set("postcode")} className={field} /></label>
            <label className={label}>Country<input required maxLength={64} value={form.country} onChange={set("country")} className={field} /></label>
            <label className={label}>Document type
              <select value={form.docType} onChange={set("docType")} className={field}>
                <option value="utility_bill">Utility bill</option>
                <option value="bank_statement">Bank statement</option>
                <option value="government_letter">Government letter</option>
              </select>
            </label>
            <label className={label}>Date on the document<input required type="date" value={form.issuedOn} onChange={set("issuedOn")} className={field} /></label>
            <PhotoPicker label="Photo of the document" file={file} onPick={setFile} />
            <PhotoPicker label="Selfie, face clearly visible" file={selfie} onPick={setSelfie} />
          </div>
          <label className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300">
            <input type="checkbox" required checked={attested} onChange={(e) => setAttested(e.target.checked)} className="mt-0.5 accent-amber-500" />
            I confirm these are mine and unchanged. I agree that AEGT, our verification service, checks them, including with AI.
          </label>
          {error && <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50">
              {busy ? "Uploading..." : "Submit for Review"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
