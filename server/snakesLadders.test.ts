import test from 'node:test';
import assert from 'node:assert/strict';
import { SNAKES_SHIELDS, applySnakesRoll, getTileMultiplier, snakesMaxMultiplier, type SnakesRiskMode } from '../src/games/studio/snakesEngine.ts';

const MODES: SnakesRiskMode[] = ['classic', 'viper', 'inferno'];

test('Snakes & Ladders: the multiplier is a martingale, so no cash-out strategy beats 94%', () => {
  for (const mode of MODES) {
    for (const K of [2, 40, 101]) {
      let sum = 0;
      const N = 60000;
      for (let i = 0; i < N; i++) {
        let tile = 1, sh = SNAKES_SHIELDS[mode], rolls = 0, pay = 0;
        for (;;) {
          const o = applySnakesRoll({ mode, currentTile: tile, diceValue: 1 + Math.floor(Math.random() * 6), shields: sh });
          tile = o.finalTile; sh = o.shieldsAfter; rolls++;
          if (o.event === 'bust') break;
          if (o.event === 'victory' || tile >= K || rolls >= 100) { pay = o.multiplierAfter; break; }
        }
        sum += pay;
      }
      const rtp = sum / N;
      assert.ok(rtp > 0.85 && rtp < 1.03, `${mode} cash at ${K}: rtp ${rtp}`);
    }
  }
});

test('Snakes & Ladders: multipliers are consistent', () => {
  for (const mode of MODES) {
    assert.equal(getTileMultiplier(1, mode), 0.94);
    assert.ok(Math.abs(getTileMultiplier(100, mode) - snakesMaxMultiplier(mode)) < 0.001);
    assert.equal(getTileMultiplier(50, mode, 0), 0);
  }
});
