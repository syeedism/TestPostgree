import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGE_CATALOG, cleanBadgeInfo, resolveBadge, catalogBadge } from './badgeCatalog.ts';

test('every badge has its own id, and the warning group is only SCAMMER', () => {
  const ids = BADGE_CATALOG.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['nodepo', 'farmer', 'mod', 'dev', 'support', 'streamer', 'degen', 'queen', 'king', 'ambassador', 'winner', 'loser', 'reporter', 'scammer', 'vip_bronze', 'vip_legend']) assert.ok(ids.includes(id), id);
  assert.deepEqual(BADGE_CATALOG.filter((b) => resolveBadge(b, undefined).warning).map((b) => b.id), ['scammer']);
});

test('admin texts replace the defaults; blanks fall back; VIP never reviews withdrawals', () => {
  const king = catalogBadge('king')!;
  assert.equal(resolveBadge(king, { perks: '' }).perks, king.perks);
  assert.equal(resolveBadge(king, { perks: 'Double rain' }).perks, 'Double rain');
  assert.equal(resolveBadge(king, undefined).reviewWithdrawals, false);
  assert.equal(resolveBadge(catalogBadge('vip_gold')!, { reviewWithdrawals: true }).reviewWithdrawals, false);
  assert.throws(() => cleanBadgeInfo({ warning: 'yes' }), /on or off/);
  assert.equal(cleanBadgeInfo({}).reviewWithdrawals, false);
});
