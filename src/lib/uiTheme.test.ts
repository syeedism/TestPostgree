import test from 'node:test';
import assert from 'node:assert/strict';
import { buildThemeCss, mixHex, readableOn, sanitizeUiTheme, UI_THEME_PRESETS } from './uiTheme.ts';

test('sanitize keeps only valid values', () => {
  assert.deepEqual(sanitizeUiTheme({ primary: '#abc123', secondary: 'red', pageBg: '#11100e;}body{display:none', radius: 'round', motion: 'weird', font: 'elegant' }), {
    primary: '#ABC123',
    radius: 'round',
    font: 'elegant',
  });
  assert.deepEqual(sanitizeUiTheme(null), {});
  assert.deepEqual(sanitizeUiTheme('x'), {});
});

test('default theme produces no CSS and nothing can inject', () => {
  assert.equal(buildThemeCss({}), '');
  assert.equal(buildThemeCss(undefined), '');
  const css = buildThemeCss({ primary: '#ff0000;}body{x:y' as string });
  assert.equal(css, '');
});

test('presets build CSS with the chosen colors', () => {
  for (const p of UI_THEME_PRESETS.slice(1)) {
    const css = buildThemeCss(p.theme);
    assert.ok(css.includes(`--color-amber-500:${p.theme.primary!.toUpperCase()}`), p.id);
    assert.ok(css.includes('[data-hd="header"]'), p.id);
  }
});

test('motion and radius rules', () => {
  assert.ok(buildThemeCss({ motion: 'off' }).includes('animation-duration:.01ms'));
  assert.ok(buildThemeCss({ motion: 'calm' }).includes('animation-iteration-count:1'));
  assert.ok(buildThemeCss({ radius: 'sharp' }).includes('--radius-xl:0.150rem'));
  assert.equal(buildThemeCss({ radius: 'normal' }), '');
});

test('color helpers', () => {
  assert.equal(mixHex('#000000', '#FFFFFF', 0.5), '#808080');
  assert.equal(readableOn('#FFFFFF'), '#1A0F05');
  assert.equal(readableOn('#101010'), '#FFFFFF');
});

test('zoom, fonts and moved elements', () => {
  const t = sanitizeUiTheme({ zoom: 112, font: 'classic', bodyFont: 'rounded', elements: [{ sel: 'body > header:nth-of-type(1) > button[aria-label="Search games"]', x: 12.4, y: -3, scale: 1.234 }] });
  assert.deepEqual(t, { font: 'classic', bodyFont: 'rounded', zoom: 110, elements: [{ sel: 'body > header:nth-of-type(1) > button[aria-label="Search games"]', x: 12, y: -3, scale: 1.25 }] });
  const css = buildThemeCss(t);
  assert.ok(css.includes('html{font-size:110%}'));
  assert.ok(css.includes('button[aria-label="Search games"]{transform:translate(12px,-3px) scale(1.25)}'));
  assert.ok(css.includes('--font-sans:ui-rounded'));
  assert.equal(sanitizeUiTheme({ zoom: 500 }).zoom, 130);
  assert.equal(sanitizeUiTheme({ zoom: 100 }).zoom, undefined);
});

test('element selectors cannot break out of their rule', () => {
  const bad = ['a{color:red}', 'a;b', 'a</style>', '@import x', 'a/**/b', 'a\\62', ' a', 'a"b', '', 'x'.repeat(401)];
  for (const sel of bad) assert.equal(sanitizeUiTheme({ elements: [{ sel, x: 5 }] }).elements, undefined, sel);
  assert.equal(sanitizeUiTheme({ elements: [{ sel: 'div', x: 0, y: 0, scale: 1 }] }).elements, undefined);
  const many = Array.from({ length: 300 }, (_, i) => ({ sel: `div:nth-of-type(${i + 1})`, x: 1 }));
  assert.equal(sanitizeUiTheme({ elements: many }).elements?.length, 150);
});

test('added elements: safe links and pictures only, bad ones dropped', () => {
  const t = sanitizeUiTheme({
    added: [
      { id: 'abcd1234', kind: 'button', text: '  Join VIP  ', href: 'https://hourdrop.online/vip', newTab: true, pin: 'page', anchor: 'main[data-hd="main"]', x: 10.6, y: -4, w: 150, h: 44, fontSize: 14, color: '#112233', bg: 'red' },
      { id: 'efgh5678', kind: 'link', text: 'Bad', href: 'javascript:alert(1)', pin: 'screen', x: 0, y: 0, w: 100, h: 30 },
      { id: 'ijkl9012', kind: 'image', src: 'http://evil.example/x.png', pin: 'page', x: 0, y: 0, w: 100, h: 100 },
      { id: 'mnop3456', kind: 'text', text: '', pin: 'page', x: 0, y: 0, w: 100, h: 30 },
      { id: 'qrst7890', kind: 'image', src: 'https://cdn.example.com/a.png', href: '/promotions', pin: 'page', anchor: 'div{}', x: 5, y: 5, w: 5, h: 99999 },
      { id: 'BAD ID', kind: 'text', text: 'x', pin: 'page', x: 0, y: 0, w: 10, h: 10 },
    ],
  });
  assert.deepEqual(t.added, [
    { id: 'abcd1234', kind: 'button', pin: 'page', anchor: 'main[data-hd="main"]', x: 11, y: -4, w: 150, h: 44, text: 'Join VIP', href: 'https://hourdrop.online/vip', newTab: true, fontSize: 14, color: '#112233' },
    { id: 'efgh5678', kind: 'link', pin: 'screen', x: 0, y: 0, w: 100, h: 30, text: 'Bad', fontSize: 14 },
    { id: 'qrst7890', kind: 'image', pin: 'page', anchor: 'body', x: 5, y: 5, w: 16, h: 1600, src: 'https://cdn.example.com/a.png', href: '/promotions' },
  ]);
  assert.equal(sanitizeUiTheme({ added: [{ id: 'abcd1234', kind: 'link', text: 'x', href: '//evil.example', pin: 'page', x: 0, y: 0, w: 10, h: 10 }] }).added?.[0].href, undefined);
});
