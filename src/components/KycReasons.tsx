/** Why the automatic check passed the submission to a person. Nothing is shown when there is no answer. */
export function KycReasons({ checks }: { checks?: string[] }) {
  if (!checks?.length) return null;
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
      <p className="font-semibold">The automatic check passed this to our team because:</p>
      <ul className="mt-1 list-disc pl-4 space-y-0.5">{checks.map((c) => <li key={c}>{c}</li>)}</ul>
    </div>
  );
}
