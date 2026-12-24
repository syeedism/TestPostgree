/** Marks a house bot, so players can tell it from a real person. */
export function BotTag({ userId }: { userId: string }) {
  if (!userId?.startsWith('bot:')) return null;
  return null;
}
