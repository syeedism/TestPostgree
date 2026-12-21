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
