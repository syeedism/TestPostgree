import assert from 'node:assert/strict';
import test from 'node:test';
import { renderRainbotTemplate, resolveRainbotMessage } from './rainbotMessages.ts';

test('default template renders like the old hard-coded text', () => {
  const text = resolveRainbotMessage(undefined, 'wagerReport', {
    roundId: 'W1', pot: '50.00', joiners: '2', joinerWord: 'joiners', share: '25.0000', payouts: 'a: $25.0000',
  });
  assert.equal(text, 'Wager Rain Drop (W1) — $50.00 Pot split equally across 2 joiners ($25.0000 USDT each). Payouts: a: $25.0000');
});
test('disabled and custom templates', () => {
  assert.equal(resolveRainbotMessage({ rainbotEnabled: false }, 'balanceStart', {}), null);
  assert.equal(resolveRainbotMessage({ rainbotMessages: { balanceStart: { enabled: false } } }, 'balanceStart', {}), null);
  assert.equal(resolveRainbotMessage({ rainbotMessages: { balanceStart: { template: 'Rain {roundId}!' } } }, 'balanceStart', { roundId: 'R9' }), 'Rain R9!');
  assert.equal(renderRainbotTemplate('Hi {nope} there', {}), 'Hi there');
});
