/**
 * Hourdrop Studio pattern slots — full-round server engine.
 *
 * Plays one complete round (base spin + any free spins / respins) from a single provably-fair random
 * stream. The pure reel/cluster maths live in `src/games/studio/patterns.ts`; this file only strings the
 * spins together and applies the per-slot win cap. The client replays the returned spins.
 */
import {
  spinMegaways, spinHexagonal, spinVaultBase, spinReactor7x7, spinArcadeDrum,
  createVaultRespinState, stepVaultRespin,
} from '../src/games/studio/patterns.ts';
import { SLOT_MAP } from '../src/games/studio/catalog.ts';
import type { PatternSlotId, VaultRespinState } from '../src/games/studio/types.ts';

export type Rng = () => number;

export const STUDIO_SLOT_IDS: PatternSlotId[] = ['iron-megaways', 'solar-hive', 'vault-breaker', 'forge-reactor', 'neon-drum'];
export const MAX_WIN_X: Record<PatternSlotId, number> = {
  'iron-megaways': 20000, 'solar-hive': 15000, 'vault-breaker': 5000, 'forge-reactor': 12000, 'neon-drum': 10000,
};
/** Max number of spins in one round (base + free spins incl. retriggers). */
export const MAX_ROUND_SPINS = 30;
/** Share of base spins that win (or trigger the feature). Spins are re-drawn until they match the roll. */
export const BASE_HIT_RATE: Partial<Record<PatternSlotId, number>> = {
  'iron-megaways': 0.3, 'solar-hive': 0.3, 'forge-reactor': 0.32,
};

/** Measured over 1.5M rounds each with `node scripts/studio-rtp.ts 1500000 <slot>`; the resolver rescales to the house edge. */
export const RAW_RTP: Record<PatternSlotId, number> = {
  'iron-megaways': 0.927,
  'solar-hive': 0.9272,
  'vault-breaker': 0.9483,
  'forge-reactor': 0.9373,
  'neon-drum': 0.9414,
};

export type { StudioSpinRec } from '../src/games/studio/replay.ts';
import type { StudioSpinRec } from '../src/games/studio/replay.ts';
export interface StudioRound {
  slotId: PatternSlotId;
  spins: StudioSpinRec[];
  /** total win in bet multiples (raw) */
  total: number;
  bonusSpins: number;
  triggered: boolean;
  capped: boolean;
  biggestSpin: number;
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function playStudioRound(slotId: PatternSlotId, bet: number, rng: Rng): StudioRound {
  const slot = SLOT_MAP[slotId];
  const cap = MAX_WIN_X[slotId];
  const spins: StudioSpinRec[] = [];
  let total = 0;
  let capped = false;
  let biggest = 0;
  const add = (rec: StudioSpinRec) => {
    spins.push(rec);
    total += rec.winX;
    biggest = Math.max(biggest, rec.winX);
    if (total >= cap) { total = cap; capped = true; }
  };

  if (slotId === 'vault-breaker') {
    const base = spinVaultBase({ bet, rng });
    let winX = base.lineWin / bet;
    let respins: VaultRespinState[] | undefined;
    if (base.triggeredHoldWin) {
      respins = [];
      let st = createVaultRespinState(base.lockedOrbs, bet, rng);
      for (let i = 0; i < 200 && st.active; i++) {
        st = stepVaultRespin(st, bet, rng);
        respins.push(st);
      }
      winX += st.totalLockedValue / bet;
    }
    add({ phase: 'base', outcome: base, respins, winX: r4(winX) });
    return { slotId, spins, total: r4(total), bonusSpins: 0, triggered: base.triggeredHoldWin, capped, biggestSpin: r4(biggest) };
  }

  const play = (isBonus: boolean, mult: number): any => {
    switch (slotId) {
      case 'iron-megaways': return spinMegaways({ bet, rng, isBonus, startMultiplier: isBonus ? mult : 1 });
      case 'solar-hive': return spinHexagonal({ bet, rng, isBonus });
      case 'forge-reactor': return spinReactor7x7({ bet, rng, isBonus });
      default: return spinArcadeDrum({ bet, rng, isBonus });
    }
  };

  const hitRate = BASE_HIT_RATE[slotId];
  let first = play(false, 1);
  if (hitRate !== undefined) {
    const wantHit = rng() < hitRate;
    for (let i = 0; i < 80; i++) {
      const isHit = first.totalWin > 0 || first.triggeredBonus;
      if (isHit === wantHit) break;
      first = play(false, 1);
    }
  }
  add({ phase: 'base', outcome: first, winX: r4(first.totalWin / bet) });
  const triggered = Boolean(first.triggeredBonus);
  let left = triggered ? slot.bonusSpins : 0;
  let mult = first.finalMultiplier ?? 1;
  let bonusSpins = left;
  while (left > 0 && spins.length < MAX_ROUND_SPINS && !capped) {
    left--;
    const o = play(true, mult);
    if (slotId === 'iron-megaways') mult = o.finalMultiplier ?? mult;
    add({ phase: 'bonus', outcome: o, winX: r4(o.totalWin / bet) });
    if (o.triggeredBonus) { left = slot.bonusSpins; bonusSpins += slot.bonusSpins; }
  }
  return { slotId, spins, total: r4(total), bonusSpins, triggered, capped, biggestSpin: r4(biggest) };
}
