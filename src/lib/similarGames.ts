/**
 * Splits a provider's game list into one game per "family" (Unique) and the look-alikes (Archive).
 *
 * Two games are in the same family when, after the name is cleaned up, their first two words match
 * (Big Bass Bonanza, Big Bass Splash and Big Bass Xmas Xtreme are one family), or when they share a picture.
 * Cleaning drops numbers, Roman numerals, words like "of" and "the", and edition words such as Deluxe,
 * Megaways, Xmas, 1000, Bonus Buy or Remastered. In each family the featured, hot or new game stays in Unique,
 * otherwise the one with the shortest name; every other game moves to Archive, so none is lost.
 */
export interface SimilarGame {
  slug: string;
  name: string;
  thumbnail?: string;
  featured?: boolean;
  isHot?: boolean;
  isNew?: boolean;
}

const STOP = new Set(['of', 'the', 'a', 'an', 'and', 'to', 'in', 'on', 'at', 'for', 'with', 'vs']);
const EDITION = new Set([
  'deluxe', 'megaways', 'xmas', 'christmas', 'halloween', 'easter', 'valentine', 'valentines', 'summer', 'winter',
  'bonus', 'buy', 'extreme', 'xtreme', 'edition', 'remastered', 'remix', 'reloaded', 'dice', 'scratch', 'plus',
  'max', 'xl', 'xxl', 'ultimate', 'classic', 'mini', 'pro', 'new', 'hd', 'hold', 'win', 'ways', 'cash', 'collect',
  'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
]);

export function familyKey(name: string): string {
  const words = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !/^\d+x?$/.test(w) && !STOP.has(w) && !EDITION.has(w));
  return words.slice(0, 2).join(' ') || name.toLowerCase().trim();
}

const rank = (g: SimilarGame) => (g.featured ? 0 : g.isHot ? 1 : g.isNew ? 2 : 3);

export function splitSimilar<T extends SimilarGame>(games: T[]): { unique: T[]; archive: Array<T & { similarTo: string }> } {
  // Families: same cleaned name, or the same picture
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const join = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const byThumb = new Map<string, string>();
  for (const g of games) {
    const k = `n:${familyKey(g.name)}`;
    if (!parent.has(k)) parent.set(k, k);
    if (g.thumbnail) {
      const t = byThumb.get(g.thumbnail);
      if (t) join(t, k);
      else byThumb.set(g.thumbnail, k);
    }
  }
  const families = new Map<string, T[]>();
  for (const g of games) {
    const root = find(`n:${familyKey(g.name)}`);
    families.set(root, [...(families.get(root) ?? []), g]);
  }
  const keep = new Set<string>();
  const leader = new Map<string, T>();
  for (const list of families.values()) {
    const best = list.slice().sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length || games.indexOf(a) - games.indexOf(b))[0];
    keep.add(best.slug);
    for (const g of list) leader.set(g.slug, best);
  }
  return {
    unique: games.filter((g) => keep.has(g.slug)),
    archive: games.filter((g) => !keep.has(g.slug)).map((g) => ({ ...g, similarTo: leader.get(g.slug)!.name })),
  };
}
