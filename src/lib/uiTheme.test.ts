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
  assert.ok(css.includes('button[aria-label="Search games"]{translate:12px -3px;scale:1.25}'));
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
