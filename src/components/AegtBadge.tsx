/** Who does the automatic identity check. */
export function AegtBadge() {
  return (
    <a
      href="https://aegtverify.vercel.app/kyc"
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs text-stone-700 dark:text-stone-300"
    >
      <img src="/aegt-logo.webp" alt="AEGT" className="h-9 w-9 object-contain" />
      <span>Identity verification powered by <strong className="text-stone-900 dark:text-white">AEGT Verify</strong></span>
    </a>
  );
}
