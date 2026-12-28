import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptFriend, badgeSendsWithdrawalsToReview, canMessage, friendState, hasBadge, pair, requestFriend, saveBadgeInfo, seesStats, sendMessage, setBadge, tipIsPrivate, useSocialDb, loadSocial, isIncognito } from './social.ts';

/** Just enough of the two tables for the rules. */
function fake(privacy: any[] = []) {
  const friends: any[] = [];
  const messages: any[] = [];
  return {
    messages,
    query: async (sql: string, p: any[] = []) => {
      const find = () => friends.find((f) => f.low === p[0] && f.high === p[1]);
      if (sql.startsWith('SELECT user_id, incognito')) return { rows: privacy };
      if (sql.startsWith('SELECT 1 FROM social_messages')) return { rows: messages.filter((m) => m[1] === p[0] && m[2] === p[1]) };
      if (sql.startsWith('SELECT requested_by')) return { rows: find() ? [find()] : [] };
      if (sql.startsWith('SELECT COUNT(*) AS n FROM social_friends')) return { rows: [{ n: friends.filter((f) => f.requested_by === p[0] && !f.accepted).length }] };
      if (sql.startsWith('INSERT INTO social_friends')) friends.push({ low: p[0], high: p[1], requested_by: p[2], accepted: false });
      if (sql.startsWith('UPDATE social_friends')) {
        const f = find();
        if (f && f.requested_by === p[2]) { f.accepted = true; return { rows: [], rowCount: 1 }; }
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith('INSERT INTO social_messages')) messages.push(p);
      return { rows: [], rowCount: 0 };
    },
  };
}

test('only the person asked can accept, and only friends can message', async () => {
  const d = fake();
  useSocialDb(() => d);
  assert.equal(await requestFriend('a', 'b'), 'sent');
  await assert.rejects(acceptFriend('a', 'b'), /no request/);
  await assert.rejects(sendMessage('a', 'b', 'hi'), /not accepting/);
  await assert.rejects(sendMessage('c', 'b', 'hi'), /not accepting/);
  assert.equal(await requestFriend('b', 'a'), 'friends');
  assert.equal((await sendMessage('a', 'b', ' hi ')).text, 'hi');
  await assert.rejects(sendMessage('a', 'b', 'x'.repeat(501)), /characters/);
  assert.equal(d.messages.length, 1);
});

test('incognito hides stats from players but never from admins or yourself', async () => {
  const d = fake([{ user_id: 'shy', incognito: true, hide_tips: false }, { user_id: 'quiet', incognito: false, hide_tips: true }]);
  useSocialDb(() => d);
  await loadSocial();
  assert.equal(isIncognito('shy'), true);
  assert.equal(seesStats({ id: 'x', isAdmin: false }, 'shy'), false);
  assert.equal(seesStats({ id: 'x', isAdmin: true }, 'shy'), true);
  assert.equal(seesStats({ id: 'shy', isAdmin: false }, 'shy'), true);
  assert.equal(tipIsPrivate('x', 'quiet'), true);
  assert.equal(tipIsPrivate('quiet', 'x'), true);
  assert.equal(tipIsPrivate('x', 'y'), false);
});

test('a friendship has one row whoever asks', () => {
  assert.deepEqual(pair('b', 'a'), ['a', 'b']);
  assert.equal(friendState({ requested_by: 'a', accepted: false }, 'b'), 'received');
});

test('admin and support can always write and be answered; others respect the settings', async () => {
  const d = fake([{ user_id: 'closed', incognito: false, hide_tips: false, no_requests: true, no_messages: true }]);
  useSocialDb(() => d);
  await loadSocial();
  const staff = (id: string) => id === 'help';
  await assert.rejects(requestFriend('a', 'closed'), /not accepting friend requests/);
  // Friends made before the setting was switched off still cannot write.
  await requestFriend('closed', 'a');
  await requestFriend('a', 'closed');
  await assert.rejects(sendMessage('a', 'closed', 'hi', staff), /not accepting your messages/);
  assert.equal(await canMessage('closed', 'help', staff), false);
  await sendMessage('help', 'closed', 'hello', staff);
  assert.equal(await canMessage('closed', 'help', staff), true);
  assert.equal((await sendMessage('closed', 'help', 'thanks', staff)).text, 'thanks');
});

test('title badges and badge info: words only, off by default, admin texts kept', async () => {
  const rows: any[] = [];
  const d = {
    query: async (sql: string, p: any[] = []) => {
      if (sql.startsWith('INSERT INTO social_badges')) rows.push({ user_id: p[0], badge: p[1] });
      if (sql.startsWith('SELECT user_id, badge FROM social_badges')) return { rows };
      return { rows: [], rowCount: 0 };
    },
  };
  useSocialDb(() => d);
  await loadSocial();
  await setBadge('p1', 'scammer', true);
  await setBadge('p1', 'loser', true);
  assert.equal(hasBadge('p1', 'scammer'), true);
  // No switch is on until the admin saves one.
  assert.equal(badgeSendsWithdrawalsToReview('p1'), false);
  await assert.rejects(saveBadgeInfo('nope', {}), /does not exist/);
  await assert.rejects(saveBadgeInfo('king', { perks: 'x'.repeat(601) }), /600/);
  const saved = await saveBadgeInfo('loser', { name: ' LOSER ', perks: 'Free hugs', reviewWithdrawals: false });
  assert.equal(saved.name, 'LOSER');
  assert.equal(badgeSendsWithdrawalsToReview('p1'), false);
  await saveBadgeInfo('scammer', { reviewWithdrawals: true });
  assert.equal(badgeSendsWithdrawalsToReview('p1'), true);
  assert.equal(badgeSendsWithdrawalsToReview('p2'), false);
});
