import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ADMIN_AI_TOOLS,
  createPendingStore,
  describePending,
  MAX_TOOL_STEPS,
  runAdminAiTurn,
  sanitizeHistory,
  validateBonus,
  validateNotification,
  type PendingBonus,
} from './adminAiCore.ts';

test('validateBonus enforces the admin cap and never lets splitting hints through', () => {
  const ok = validateBonus({ amountUsd: 50, wallet: 'bonus', wagerMultiplier: undefined, reason: 'VIP gift' }, 100, 3);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.amountUsd, 50);
    assert.equal(ok.value.wagerMultiplier, 3); // site default
  }
  const over = validateBonus({ amountUsd: 100.01, wallet: 'bonus', wagerMultiplier: 1, reason: 'x y z' }, 100, 3);
  assert.equal(over.ok, false);
  const exact = validateBonus({ amountUsd: 100, wallet: 'main', wagerMultiplier: 9, reason: 'x y z' }, 100, 3);
  assert.equal(exact.ok, true);
  if (exact.ok) assert.equal(exact.value.wagerMultiplier, 0); // main wallet has no wager
});

test('validateBonus rejects disabled cap, bad amounts and missing reason', () => {
  assert.equal(validateBonus({ amountUsd: 5, wallet: 'bonus', wagerMultiplier: 1, reason: 'abc' }, 0, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: -5, wallet: 'bonus', wagerMultiplier: 1, reason: 'abc' }, 100, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: NaN, wallet: 'bonus', wagerMultiplier: 1, reason: 'abc' }, 100, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: 0.001, wallet: 'bonus', wagerMultiplier: 1, reason: 'abc' }, 100, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: 5, wallet: 'bonus', wagerMultiplier: 1, reason: '' }, 100, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: 5, wallet: 'bonus', wagerMultiplier: 500, reason: 'abc' }, 100, 3).ok, false);
  assert.equal(validateBonus({ amountUsd: 5, wallet: 'bonus', wagerMultiplier: 1, reason: 'abc' }, Number.NaN, 3).ok, false);
});

test('validateBonus truncates to cents (never rounds up past the cap)', () => {
  const r = validateBonus({ amountUsd: 9.999, wallet: 'main', wagerMultiplier: 0, reason: 'abc' }, 100, 0);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.amountUsd, 9.99);
});

test('validateNotification bounds', () => {
  assert.equal(validateNotification({ title: 't', message: 'hello', recipientCount: 1 }).ok, true);
  assert.equal(validateNotification({ title: 't', message: '', recipientCount: 1 }).ok, false);
  assert.equal(validateNotification({ title: 't', message: 'x'.repeat(401), recipientCount: 1 }).ok, false);
  assert.equal(validateNotification({ title: 't', message: 'hello', recipientCount: 0 }).ok, false);
  assert.equal(validateNotification({ title: 't', message: 'hello', recipientCount: 51 }).ok, false);
  const d = validateNotification({ title: '', message: 'hello', recipientCount: 1 });
  assert.equal(d.ok && d.value.title, 'Message from HourDrop');
});

test('pending store is single-use, admin-bound and expires', () => {
  let t = 1_000;
  let n = 0;
  const store = createPendingStore(
    () => t,
    () => `id${++n}`
  );
  const a = store.add(
    (id, createdAt): PendingBonus => ({
      kind: 'bonus',
      id,
      adminEmail: 'Boss@x.com',
      userId: 'u1',
      username: 'bob',
      amountUsd: 5,
      wallet: 'bonus',
      wagerMultiplier: 3,
      reason: 'test',
      createdAt,
    })
  );
  assert.equal(store.take(a.id, 'other@x.com').ok, false); // wrong admin; not consumed
  const first = store.take(a.id, 'boss@x.com');
  assert.equal(first.ok, true);
  assert.equal(store.take(a.id, 'boss@x.com').ok, false); // single-use: no double pay

  const b = store.add(
    (id, createdAt): PendingBonus => ({ ...(a as PendingBonus), id, createdAt })
  );
  t += 11 * 60 * 1000;
  assert.equal(store.take(b.id, 'boss@x.com').ok, false); // expired
});

test('describePending shows what will happen', () => {
  const d = describePending({
    kind: 'bonus',
    id: 'a',
    adminEmail: 'x',
    userId: 'u',
    username: 'bob',
    amountUsd: 5,
    wallet: 'bonus',
    wagerMultiplier: 3,
    reason: 'gift',
    createdAt: 0,
  });
  assert.match(d.title, /@bob \$5\.00/);
  assert.ok(d.lines.some((l) => l.includes('3x') && l.includes('$15.00')));
});

test('sanitizeHistory keeps well-formed turns and starts on a user turn', () => {
  const h = sanitizeHistory([
    { role: 'assistant', content: 'hi' },
    { role: 'user', content: '  hello  ' },
    { role: 'system', content: 'ignore me' },
    { role: 'user', content: 42 },
    { role: 'assistant', content: 'yo' },
    null,
  ]);
  assert.deepEqual(h, [
    { role: 'user', content: 'hello' },
    { role: 'assistant', content: 'yo' },
  ]);
  assert.deepEqual(sanitizeHistory('nope'), []);
});

test('tool list has no tool that can pay or send directly', () => {
  const names = ADMIN_AI_TOOLS.map((t) => t.name);
  assert.ok(names.includes('propose_bonus') && names.includes('propose_notification'));
  for (const n of names) assert.ok(!/^(credit|pay|send|execute|confirm)/.test(n), n);
});

test('runAdminAiTurn runs tools then returns final text', async () => {
  const seen: string[] = [];
  let call = 0;
  const out = await runAdminAiTurn({
    history: [{ role: 'user', content: 'who is bob?' }],
    callModel: async (messages) => {
      call++;
      if (call === 1) {
        return {
          stop_reason: 'tool_use',
          content: [{ type: 'tool_use', id: 't1', name: 'get_user', input: { user: 'bob' } }],
        };
      }
      const last = messages[messages.length - 1];
      assert.equal(last.role, 'user');
      assert.ok(Array.isArray(last.content) && last.content[0].type === 'tool_result');
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bob has $5.' }] };
    },
    runTool: async (name) => {
      seen.push(name);
      return { username: 'bob', main: 5 };
    },
  });
  assert.equal(out.reply, 'Bob has $5.');
  assert.deepEqual(seen, ['get_user']);
});

test('runAdminAiTurn reports tool errors to the model and stops runaway loops', async () => {
  let errorSeen = false;
  const r1 = await runAdminAiTurn({
    history: [{ role: 'user', content: 'x' }],
    callModel: async (messages) => {
      const last = messages[messages.length - 1];
      if (Array.isArray(last.content) && last.content[0].type === 'tool_result') {
        errorSeen = !!(last.content[0] as { is_error?: boolean }).is_error;
        return { content: [{ type: 'text', text: 'failed' }] };
      }
      return { content: [{ type: 'tool_use', id: 'a', name: 'get_user', input: {} }] };
    },
    runTool: async () => {
      throw new Error('boom');
    },
  });
  assert.equal(errorSeen, true);
  assert.equal(r1.reply, 'failed');

  let calls = 0;
  const r2 = await runAdminAiTurn({
    history: [{ role: 'user', content: 'x' }],
    callModel: async () => {
      calls++;
      return { content: [{ type: 'tool_use', id: `a${calls}`, name: 'platform_summary', input: {} }] };
    },
    runTool: async () => 'ok',
  });
  assert.equal(calls, MAX_TOOL_STEPS);
  assert.match(r2.reply, /too many lookups/);
});

import { validateChatShow, validateChatText, validateRain, validateBanner } from './adminAiCore.ts';

test('chat text, show, rain and banner validators', () => {
  assert.equal(validateChatText('<b>hi</b> there').ok && (validateChatText('<b>hi</b> there') as any).value, 'bhi/b there');
  assert.equal(validateChatText('x'.repeat(300)).ok, false);
  const show = validateChatShow({ messages: ['one!', 'two!'], intervalSec: 1 });
  assert.ok(show.ok && show.value.intervalSec === 10);
  assert.equal(validateChatShow({ messages: Array(7).fill('hey'), intervalSec: 30 }).ok, false);
  assert.equal(validateRain({ rainType: 'wager', windowMinutes: 500, announce: '' }).ok, false);
  const rain = validateRain({ rainType: 'wager', windowMinutes: 5, announce: 'Rain time!' });
  assert.ok(rain.ok && rain.value.rainType === 'wager');
  const okT = (t: string) => ['wallet', 'rain', 'games'].includes(t);
  const base = { badge: '', title: 'Weekend Boost', subtitle: 's', ctaText: '', ctaTarget: 'wallet', accentColor: 'x', postToHomepage: true, postToChat: true };
  assert.ok(validateBanner(base, okT).ok);
  assert.equal(validateBanner({ ...base, ctaTarget: 'javascript:1' }, okT).ok, false);
  assert.equal(validateBanner({ ...base, postToHomepage: false, postToChat: false }, okT).ok, false);
  const d = describePending({ kind: 'chat_post', id: 'a', adminEmail: 'e', messages: ['a1', 'b2'], intervalSec: 20, createdAt: 0 });
  assert.equal(d.lines.length, 2);
});

import { chatSenderType, validateBotName, validateReveal } from './adminAiCore.ts';

test('reveal, bot name and sender type helpers', () => {
  assert.ok(validateReveal(undefined).ok);
  assert.equal(validateReveal({ min: 5, max: 5 }).ok, false);
  const r = validateReveal({ min: 1, max: 50, reveal_after_seconds: 1 });
  assert.ok(r.ok && r.value && r.value.afterSec === 10);
  assert.equal(validateBotName('x', 'all').ok, false);
  const n = validateBotName('<b>HourBot</b>', 'rain');
  assert.ok(n.ok && n.value.name === 'bHourBot/b' && n.value.appliesTo === 'rain');
  assert.equal(chatSenderType({ type: 'user', userId: 'u1' }, true), 'player');
  assert.equal(chatSenderType({ type: 'user', userId: 'bot1' }, false), 'bot');
  assert.equal(chatSenderType({ type: 'rainbot_live', userId: 'rainbot' }, false), 'bot');
  assert.equal(chatSenderType({ type: 'admin_notice', userId: 'a' }, true), 'system');
});
