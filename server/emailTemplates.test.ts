import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildEmailLayout, buildInfoTable, escapeHtml } from './emailTemplates.ts';

const meta = { siteName: 'HourDrop', telegramUrl: 'https://t.me/Hourdrop', supportEmail: 'support@hourdrop.online', appUrl: 'https://hourdrop.online' };

test('status email shows the hero amount, logo, support links and escapes user text', () => {
  const html = buildEmailLayout(
    {
      badge: 'Deposit Approved',
      accentHex: '#34D399',
      status: 'success',
      heroLabel: 'Deposit approved',
      heroAmount: '+25.00 USDT',
      headline: 'Your deposit has arrived',
      greeting: 'Hi <b>x</b>,',
      bodyHtml: `<p>ok</p>${buildInfoTable([['Note', '<script>alert(1)</script>']])}`,
      ctaLabel: 'Open wallet',
      ctaUrl: 'https://hourdrop.online',
    },
    meta
  );
  assert.ok(html.includes('+25.00 USDT'));
  assert.ok(html.includes('https://hourdrop.online/pwa-192x192.png'));
  assert.ok(html.includes('mailto:support@hourdrop.online'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('Hi &lt;b&gt;x&lt;/b&gt;,'));
});

test('unsafe CTA urls are dropped and a missing site url hides the logo', () => {
  const html = buildEmailLayout(
    { badge: 'x', accentHex: '#fff', headline: 'h', greeting: 'g', bodyHtml: '', ctaLabel: 'Go', ctaUrl: 'javascript:alert(1)' },
    { ...meta, appUrl: '' }
  );
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('pwa-192x192'));
  assert.equal(escapeHtml(`"'&`), '&quot;&#39;&amp;');
});
