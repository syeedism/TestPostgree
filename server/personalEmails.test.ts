import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fillPlaceholders,
  makeUnsubscribeToken,
  parseDraft,
  parseTemplate,
  readUnsubscribeToken,
  skipReason,
  starterTemplates,
} from './personalEmailsCore.ts';
import { activePause, setPauseForTest, usePlayerLimitsMemoryOnly } from './playerLimits.ts';
import { checkRecipient, listTemplates, loadPersonalEmails, renderPersonalEmail, usePersonalEmailsMemoryOnly } from './personalEmails.ts';
import type { UserRecord } from './types.ts';

usePlayerLimitsMemoryOnly();
usePersonalEmailsMemoryOnly();

test('draft needs subject, headline and message', () => {
  assert.throws(() => parseDraft({ headline: 'h', message: 'm' }), /subject/);
  assert.throws(() => parseDraft({ subject: 's', message: 'm' }), /headline/);
  assert.throws(() => parseDraft({ subject: 's', headline: 'h' }), /message/);
  const d = parseDraft({ subject: ' s ', headline: 'h', message: 'm', promoCode: 'vip10' });
  assert.equal(d.subject, 's');
  assert.equal(d.promoCode, 'VIP10');
  assert.equal(d.badge, 'PERSONAL OFFER');
});

test('template keeps id and createdAt on update', () => {
  const t = parseTemplate({ name: 'A', subject: 's', headline: 'h', message: 'm' }, undefined, 100);
  const u = parseTemplate({ name: 'B', subject: 's2', headline: 'h', message: 'm' }, t, 200);
  assert.equal(u.id, t.id);
  assert.equal(u.createdAt, 100);
  assert.equal(u.updatedAt, 200);
  assert.throws(() => parseTemplate({ subject: 's', headline: 'h', message: 'm' }, undefined), /name/);
});

test('placeholders are filled, unknown braces stay', () => {
  assert.equal(fillPlaceholders('Hi {username} on {SITE}, code {code} {other}', { username: 'Ana', site: 'HourDrop', code: 'X1' }), 'Hi Ana on HourDrop, code X1 {other}');
});

test('skip rules: pause first, then email, suspended, unsubscribed, site-wide off', () => {
  const ok = { email: 'a@b.co', suspended: false, emailPromosEnabled: true, pause: null } as const;
  assert.equal(skipReason(ok, false), null);
  assert.equal(skipReason({ ...ok, pause: 'self_exclusion' }, false), 'self_exclusion');
  assert.equal(skipReason({ ...ok, pause: 'break' }, false), 'break');
  assert.equal(skipReason({ ...ok, email: 'nope' }, false), 'no_email');
  assert.equal(skipReason({ ...ok, suspended: true }, false), 'suspended');
  assert.equal(skipReason({ ...ok, emailPromosEnabled: false }, false), 'unsubscribed');
  assert.equal(skipReason({ ...ok, emailPromosEnabled: undefined }, false), null);
  assert.equal(skipReason(ok, true), 'promotions_off');
});

test('unsubscribe token: right player only, tampering fails', () => {
  const t = makeUnsubscribeToken('user_1', 'secret');
  assert.equal(readUnsubscribeToken(t, 'secret'), 'user_1');
  assert.equal(readUnsubscribeToken(t, 'other'), null);
  const forged = `${Buffer.from('user_2').toString('base64url')}.${t.split('.')[1]}`;
  assert.equal(readUnsubscribeToken(forged, 'secret'), null);
  assert.equal(readUnsubscribeToken('', 'secret'), null);
  assert.equal(readUnsubscribeToken('garbage', 'secret'), null);
});

test('self-exclusion and breaks from player limits block promo mail', () => {
  const user = { id: 'u_ex', username: 'Ex', email: 'ex@example.com', suspended: false } as UserRecord;
  assert.equal(checkRecipient(user).canSend, true);
  setPauseForTest('u_ex', 'break', Date.now() + 60_000);
  assert.equal(activePause('u_ex'), 'break');
  assert.equal(checkRecipient(user).skip, 'break');
  setPauseForTest('u_ex', 'exclusion', Number.POSITIVE_INFINITY);
  assert.equal(checkRecipient(user).skip, 'self_exclusion');
  setPauseForTest('u_ex', 'break', Date.now() - 1);
  setPauseForTest('u_ex', 'exclusion', Date.now() - 1);
  assert.equal(checkRecipient(user).canSend, true);
});

test('rendered email escapes text, shows code and unsubscribe link', () => {
  const out = renderPersonalEmail(
    parseDraft({ subject: 'Hi {username}', headline: 'Gift', message: 'Line <b>1</b>\n\nPara 2', promoCode: 'gift5' }),
    { username: 'Ana' },
    'https://example.com/api/email/unsubscribe?t=abc'
  );
  assert.equal(out.subject, 'Hi Ana');
  assert.match(out.html, /Line &lt;b&gt;1&lt;\/b&gt;/);
  assert.match(out.html, /GIFT5/);
  assert.match(out.html, /Unsubscribe from promo emails/);
  assert.match(out.text, /Unsubscribe from promo emails: https:\/\/example.com/);
});

test('starter templates are saved when the list is empty', async () => {
  await loadPersonalEmails();
  assert.equal(listTemplates().length, starterTemplates().length);
});
