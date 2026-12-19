import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateTickIntoCandles,
  calcBustDistancePercent,
  calcLiquidationPrice,
  calcNotional,
  calcPositionSize,
  calcRoePercent,
  calcSettlement,
  calcUnrealizedPnl,
  checkTpSl,
  clampLeverage,
  generateSeedCandles,
  shouldLiquidate,
  TIMEFRAME_MS,
  type FuturesPosition,
} from './futuresMath.ts';

test('leverage clamps strictly to [1, 1000]', () => {
  assert.equal(clampLeverage(0), 1);
  assert.equal(clampLeverage(-25), 1);
  assert.equal(clampLeverage(1000), 1000);
  assert.equal(clampLeverage(2500), 1000);
  assert.equal(clampLeverage(125.4), 125);
});

test('notional and position size scale accurately at 1000x leverage', () => {
  assert.equal(calcNotional(25, 1000), 25_000);
  assert.equal(calcPositionSize(100, 1000, 100_000), 1);
});

test('liquidation prices sit on the correct side and tighten at 1000x', () => {
  const entry = 100_000;
  const long10x = calcLiquidationPrice('long', entry, 10);
  const long1000x = calcLiquidationPrice('long', entry, 1000);
  const short1000x = calcLiquidationPrice('short', entry, 1000);

  assert.ok(long10x < long1000x && long1000x < entry);
  assert.ok(short1000x > entry);

  const dist1000x = calcBustDistancePercent('long', entry, long1000x);
  assert.ok(dist1000x > 0.05 && dist1000x < 0.12, `Expected ~0.075%, got ${dist1000x}`);
});

test('unrealized PnL and ROE calculate correctly for long and short positions', () => {
  const pnlLong = calcUnrealizedPnl('long', 100_000, 100_100, 1);
  assert.equal(pnlLong, 100);
  assert.equal(calcRoePercent(pnlLong, 100), 100); // +0.1% move at 1000x = +100% ROE

  const pnlShort = calcUnrealizedPnl('short', 100_000, 99_900, 1);
  assert.equal(pnlShort, 100);
  assert.equal(calcRoePercent(pnlShort, 100), 100);
});

test('liquidation and TP/SL triggers fire accurately', () => {
  assert.equal(shouldLiquidate('long', 99_900, 99_925), true);
  assert.equal(shouldLiquidate('long', 99_950, 99_925), false);
  assert.equal(shouldLiquidate('short', 100_100, 100_075), true);
  assert.equal(shouldLiquidate('short', 100_050, 100_075), false);

  assert.equal(checkTpSl('long', 101_000, 100_500, 99_500), 'tp');
  assert.equal(checkTpSl('long', 99_000, 100_500, 99_500), 'sl');
  assert.equal(checkTpSl('short', 99_000, 99_500, 100_500), 'tp');
  assert.equal(checkTpSl('short', 101_000, 99_500, 100_500), 'sl');
  assert.equal(checkTpSl('long', 100_000, 100_500, 99_500), null);
});

test('settlement clamps losses to margin and marks liquidated trades as zero payout', () => {
  const pos: FuturesPosition = {
    id: 'p1',
    marketId: 'btc',
    pairLabel: 'BTC/USDT',
    base: 'BTC',
    side: 'long',
    margin: 50,
    leverage: 1000,
    notional: 50_000,
    size: 0.5,
    entryPrice: 100_000,
    liquidationPrice: 99_925,
    openFee: 10,
    takeProfit: null,
    stopLoss: null,
    openedAt: Date.now(),
    nonce: 1,
  };

  const liq = calcSettlement(pos, 99_900, 'liquidated');
  assert.equal(liq.payout, 0);
  assert.equal(liq.realizedPnl, -50);
  assert.equal(liq.roePercent, -100);
  assert.equal(liq.won, false);

  const win = calcSettlement(pos, 100_200, 'tp');
  assert.equal(win.realizedPnl, 100);
  assert.equal(win.payout, 150);
  assert.equal(win.roePercent, 200);
  assert.equal(win.won, true);
});

test('candle aggregator updates active bucket and opens new bucket on boundary', () => {
  const base = generateSeedCandles(100, TIMEFRAME_MS['1m'], 0.0004, 10);
  const last = base[base.length - 1];
  const sameBucket = aggregateTickIntoCandles(base, 105, last.time + 15_000, TIMEFRAME_MS['1m'], 2, 10);
  assert.equal(sameBucket.length, 10);
  assert.equal(sameBucket[sameBucket.length - 1].high, Math.max(last.high, 105));
  assert.equal(sameBucket[sameBucket.length - 1].close, 105);

  const nextBucket = aggregateTickIntoCandles(sameBucket, 107, last.time + 65_000, TIMEFRAME_MS['1m'], 3, 10);
  assert.equal(nextBucket.length, 10);
  assert.equal(nextBucket[nextBucket.length - 1].time, last.time + 60_000);
  assert.equal(nextBucket[nextBucket.length - 1].close, 107);
});

test('15s timeframe aggregates ticks on 15-second boundaries', () => {
  assert.equal(TIMEFRAME_MS['15s'], 15_000);
  const base = generateSeedCandles(200, TIMEFRAME_MS['15s'], 0.0003, 6);
  const last = base[base.length - 1];
  const same = aggregateTickIntoCandles(base, 201, last.time + 10_000, TIMEFRAME_MS['15s'], 1, 6);
  assert.equal(same[same.length - 1].time, last.time);
  assert.equal(same[same.length - 1].close, 201);

  const rolled = aggregateTickIntoCandles(same, 202, last.time + 16_000, TIMEFRAME_MS['15s'], 1, 6);
  assert.equal(rolled[rolled.length - 1].time, last.time + 15_000);
  assert.equal(rolled[rolled.length - 1].close, 202);
});
