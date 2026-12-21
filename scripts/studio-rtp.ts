import { playStudioRound, STUDIO_SLOT_IDS } from '../server/studioSlotsEngine.ts';
import { setStudioPayScale } from '../src/games/studio/catalog.ts';
function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const N = Number(process.argv[2] || 200000);
const only = process.argv[3];
if (process.argv[4] !== undefined && only && process.argv[4] !== 'default') setStudioPayScale(only as any, Number(process.argv[4]));
for (const id of STUDIO_SLOT_IDS) {
  if (only && only !== id) continue;
  const rng = mulberry(12345); let sum = 0, hits = 0, trig = 0, max = 0, cap = 0, sq = 0;
  for (let i = 0; i < N; i++) { const r = playStudioRound(id, 1, rng); sum += r.total; sq += r.total * r.total; if (r.total > 0) hits++; if (r.triggered) trig++; if (r.total > max) max = r.total; if (r.capped) cap++; }
  const m = sum / N; const sd = Math.sqrt(sq / N - m * m);
  console.log(id, 'RTP', m.toFixed(4), '±', (1.96 * sd / Math.sqrt(N)).toFixed(4), 'hit', (hits / N).toFixed(3), 'trig 1/' + Math.round(N / Math.max(1, trig)), 'max', max.toFixed(0), 'cap', cap);
}
