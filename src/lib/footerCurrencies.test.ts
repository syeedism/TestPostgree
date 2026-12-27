import test from 'node:test';
import assert from 'node:assert/strict';
import { footerCurrencies } from './footerCurrencies.ts';

test('lists each enabled coin once with its networks', () => {
  assert.deepEqual(
    footerCurrencies([
      { symbol: 'USDT', network: 'BEP20', enabled: true },
      { symbol: 'usdt', network: 'ERC20', enabled: true },
      { symbol: 'USDT', network: 'TRC20', enabled: true },
      { symbol: 'BTC', network: 'Bitcoin', enabled: false },
    ]),
    [{ symbol: 'USDT', networks: ['BEP20', 'ERC20', 'TRC20'] }]
  );
});

test('shows USDT while the list is still loading', () => {
  assert.deepEqual(footerCurrencies([]), [{ symbol: 'USDT', networks: ['BEP20'] }]);
});
