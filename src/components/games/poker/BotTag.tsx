/** Marks a house bot, so players can tell it from a real person. */
export function BotTag({ userId }: { userId: string }) {
  if (!userId?.startsWith('bot:')) return null;
  return (
    <span className="ml-1 shrink-0 rounded bg-sky-600 px-1 text-[9px] font-bold leading-4 text-white">BOT</span>
  );
}
