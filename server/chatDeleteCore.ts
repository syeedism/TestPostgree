/** Picks which messages a delete request means. Pure, so it can be unit-tested. */
export function pickForDelete<T extends { id: string }>(
  rows: T[],
  input: { message_ids?: unknown; all?: unknown }
): { ok: true; rows: T[]; all: boolean } | { ok: false; error: string } {
  const ids = Array.isArray(input.message_ids) ? [...new Set(input.message_ids.map(String))] : [];
  const all = input.all === true;
  if (all && ids.length) return { ok: false, error: 'Give message ids or "all", not both.' };
  if (all) return rows.length ? { ok: true, rows, all } : { ok: false, error: 'There are no messages there.' };
  if (!ids.length) return { ok: false, error: 'Say which messages: read the chat first and pass their ids, or all=true.' };
  if (ids.length > 50) return { ok: false, error: 'At most 50 messages at once.' };
  const picked = rows.filter((r) => ids.includes(r.id));
  if (picked.length !== ids.length) return { ok: false, error: 'Some of those messages were not found. Read the chat again for current ids.' };
  return { ok: true, rows: picked, all };
}
