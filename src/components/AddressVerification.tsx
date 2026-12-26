import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { AegtFrame } from "./AegtFrame";
import { KycReasons } from "./KycReasons";

interface Summary { level1: boolean; status: "unverified" | "pending" | "verified" | "rejected"; reason: string | null; checks?: string[] }

/** Level 2 verification: proof of address. */
export function AddressVerification() {
  const [info, setInfo] = useState<Summary | null>(null);
  const load = useCallback(() => {
    apiRequest<Summary>("/api/kyc/address").then(setInfo).catch(() => setInfo(null));
  }, []);
  useEffect(load, [load]);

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
      ) : (info.status === "unverified" || info.status === "rejected") && <AegtFrame level={2} onDone={load} />}
    </div>
  );
}
