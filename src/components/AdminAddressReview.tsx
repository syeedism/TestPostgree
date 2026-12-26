import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

interface Item { userId: string; username: string; fullName: string; address: string; city?: string; postcode?: string; country?: string; docType?: string; issuedOn?: string; aegtRef?: string }

/** Proof-of-address submissions waiting for the admin. Hidden when there are none. */
export function AdminAddressReview() {
  const [items, setItems] = useState<Item[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [warnings, setWarnings] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");

  const load = () => apiRequest<{ pending: Item[] }>("/api/admin/kyc-address").then((r) => setItems(r.pending)).catch(() => setError("Could not load address checks."));
  useEffect(() => { void load(); }, []);

  const view = (id: string) =>
    apiRequest<{ image: string | null; warnings: string[] }>(`/api/admin/kyc-address/${id}`).then((r) => { setImages((m) => ({ ...m, [id]: r.image ?? "" })); setWarnings((m) => ({ ...m, [id]: r.warnings })); }).catch(() => setError("Could not open the document."));

  const decide = async (id: string, status: "verified" | "rejected") => {
    const reason = status === "rejected" ? window.prompt("Why is it rejected?") : "";
    if (reason === null) return;
    setError("");
    try {
      await apiRequest(`/api/admin/kyc-address/${id}`, { method: "POST", body: JSON.stringify({ status, reason }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
    void load();
  };

  if (!items.length && !error) return null;
  const btn = "px-3 py-1.5 rounded-lg border border-stone-500/40 text-xs font-semibold cursor-pointer";
  return (
    <div className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 space-y-3">
      <h3 className="text-xs font-bold">Level 2 address checks ({items.length})</h3>
      {error && <p className="text-xs text-rose-500">{error}</p>}
      {items.map((i) => (
        <div key={i.userId} className="text-xs space-y-2 border-t border-stone-500/20 pt-2">
          <p><strong>{i.username}</strong> · ID name: {i.fullName || "not given"}</p>
          <p>{i.aegtRef ? i.address : `${i.address}, ${i.city} ${i.postcode}, ${i.country} · ${i.docType?.replace(/_/g, " ")} dated ${i.issuedOn}`}</p>
          {i.aegtRef && <p>The documents are held by AEGT ({i.aegtRef}). <a href="https://aegtverify.vercel.app/admin/kyc" target="_blank" rel="noreferrer" className="underline">Open them in AEGT admin</a></p>}
          {warnings[i.userId]?.map((w) => <p key={w} className="text-amber-600 dark:text-amber-300">⚠ {w}</p>)}
          {!i.aegtRef && warnings[i.userId]?.length === 0 && <p className="opacity-70">No warning signs found (this does not prove it is real).</p>}
          {images[i.userId] && <img src={images[i.userId]} alt="Proof of address" className="max-h-96 rounded-lg" />}
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => void view(i.userId)}>{i.aegtRef ? "Show AEGT result" : "View document"}</button>
            <button type="button" className={btn} disabled={!images[i.userId] && !i.aegtRef} onClick={() => void decide(i.userId, "verified")}>Approve</button>
            <button type="button" className={btn} onClick={() => void decide(i.userId, "rejected")}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
