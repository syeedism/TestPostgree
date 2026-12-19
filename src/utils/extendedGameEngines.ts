import { clamp, deriveCrashPoint, hexToNormalizedFloat, roundTo } from './payoutMath';

export interface PlayingCard {
  rank: number; // 1 (A) .. 13 (K)
  suit: 'S' | 'H' | 'D' | 'C';
  label: string;
}

const SUITS: PlayingCard['suit'][] = ['S', 'H', 'D', 'C'];
const RANK_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function deriveCard(hex: string, cursor = 0): PlayingCard {
  const f = hexToNormalizedFloat(hex, cursor * 4);
  const idx = Math.floor(f * 52) % 52;
  const rank = (idx % 13) + 1;
  const suit = SUITS[Math.floor(idx / 13) % 4];
  return { rank, suit, label: `${RANK_LABELS[rank - 1]}${suit}` };
}

/* 1. Keno (40-tile board, 10 drawn numbers, hypergeometric payout table) */
export function drawKenoNumbers(hex: string): number[] {
  const pool = Array.from({ length: 40 }, (_, i) => i + 1);
  const drawn: number[] = [];
  for (let i = 0; i < 10; i++) {
    const f = hexToNormalizedFloat(hex, i * 4);
    const pick = Math.floor(f * pool.length);
    drawn.push(pool.splice(pick, 1)[0]);
  }
  return drawn.sort((a, b) => a - b);
}

const KENO_PAYOUT_BASE: Record<number, number[]> = {
  1: [0, 3.96],
  2: [0, 1.9, 4.5],
  3: [0, 1.0, 2.8, 30],
  4: [0, 0.5, 2.0, 9.0, 90],
  5: [0, 0.0, 1.4, 5.0, 22, 260],
  6: [0, 0.0, 0.8, 3.0, 11, 80, 500],
  7: [0, 0.0, 0.5, 2.0, 7.0, 35, 160, 700],
  8: [0, 0.0, 0.4, 1.5, 5.0, 18, 70, 300, 800],
  9: [0, 0.0, 0.2, 1.2, 3.5, 12, 42, 140, 450, 900],
  10: [0, 0.0, 0.1, 1.0, 3.0, 8.0, 25, 80, 250, 600, 1000],
};

export function calcKenoMultiplier(
  spots: number,
  hits: number,
  risk: 'classic' | 'low' | 'medium' | 'high' = 'classic',
  houseEdge = 1
): number {
  const riskScale = risk === 'low' ? 0.85 : risk === 'medium' ? 1.05 : risk === 'high' ? 1.25 : 1.0;
  const row = KENO_PAYOUT_BASE[clamp(Math.floor(spots), 1, 10)] || KENO_PAYOUT_BASE[1];
  const baseMult = row[hits] ?? 0;
  const edgeFactor = (100 - clamp(houseEdge, 0, 10)) / 99;
  return baseMult === 0 ? 0 : roundTo(baseMult * edgeFactor * (hits >= 3 ? riskScale : 1), 2);
}

export function resolveKenoRound(
  hex: string,
  picks: number[],
  risk: 'classic' | 'low' | 'medium' | 'high' = 'classic',
  houseEdge = 1
) {
  const uniquePicks = Array.from(new Set(picks.filter((n) => n >= 1 && n <= 40))).slice(0, 10);
  const drawn = drawKenoNumbers(hex);
  const drawnSet = new Set(drawn);
  const hits = uniquePicks.filter((n) => drawnSet.has(n)).length;
  const multiplier = calcKenoMultiplier(Math.max(1, uniquePicks.length), hits, risk, houseEdge);
  return { drawn, hits, multiplier, won: multiplier > 0 };
}

/* 2. Hilo (infinite-deck card streak) */
export function calcHiloMultiplier(currentRank: number, call: 'higher' | 'lower', houseEdge = 1): number {
  const rank = clamp(Math.floor(currentRank), 1, 13);
  const winningRanks = call === 'higher' ? Math.max(1, 14 - rank) : Math.max(1, rank);
  const prob = winningRanks / 13;
  return roundTo((1 - clamp(houseEdge, 0, 10) / 100) / prob, 4);
}

export function resolveHiloStep(hex: string, currentRank: number, call: 'higher' | 'lower', cursor = 0, houseEdge = 1) {
  const nextCard = deriveCard(hex, cursor);
  const won = call === 'higher' ? nextCard.rank >= currentRank : nextCard.rank <= currentRank;
  const multiplier = won ? calcHiloMultiplier(currentRank, call, houseEdge) : 0;
  return { nextCard, won, multiplier };
}

/* 3. Blackjack (soft/hard Ace scoring, dealer hits to 17, 3:2 natural) */
export function scoreBlackjackHand(cards: PlayingCard[]): { total: number; soft: boolean; isBlackjack: boolean; bust: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 1) {
      aces++;
      total += 11;
    } else if (c.rank >= 10) {
      total += 10;
    } else {
      total += c.rank;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return {
    total,
    soft: aces > 0,
    isBlackjack: cards.length === 2 && total === 21,
    bust: total > 21,
  };
}

export function resolveBlackjackRound(hex: string, standAt = 17) {
  let cursor = 0;
  const player: PlayingCard[] = [deriveCard(hex, cursor++), deriveCard(hex, cursor++)];
  const dealer: PlayingCard[] = [deriveCard(hex, cursor++), deriveCard(hex, cursor++)];
  while (scoreBlackjackHand(player).total < standAt) player.push(deriveCard(hex, cursor++));
  const pScore = scoreBlackjackHand(player);
  while (!pScore.bust && !pScore.isBlackjack && scoreBlackjackHand(dealer).total < 17) {
    dealer.push(deriveCard(hex, cursor++));
  }
  const dScore = scoreBlackjackHand(dealer);

  let outcome: 'blackjack' | 'win' | 'push' | 'loss' = 'loss';
  let multiplier = 0;
  if (pScore.bust) {
    outcome = 'loss';
  } else if (pScore.isBlackjack && !dScore.isBlackjack) {
    outcome = 'blackjack';
    multiplier = 2.5;
  } else if (dScore.bust || pScore.total > dScore.total) {
    outcome = 'win';
    multiplier = 2.0;
  } else if (pScore.total === dScore.total) {
    outcome = 'push';
    multiplier = 1.0;
  }
  return { player, dealer, playerTotal: pScore.total, dealerTotal: dScore.total, outcome, multiplier };
}

/* 4. Baccarat (Punto Banco third-card tableau) */
function baccaratVal(card: PlayingCard): number {
  return card.rank >= 10 ? 0 : card.rank;
}

function handMod10(cards: PlayingCard[]): number {
  return cards.reduce((acc, c) => acc + baccaratVal(c), 0) % 10;
}

export function resolveBaccaratRound(hex: string, betSide: 'player' | 'banker' | 'tie') {
  let cursor = 0;
  const player: PlayingCard[] = [deriveCard(hex, cursor++), deriveCard(hex, cursor++)];
  const banker: PlayingCard[] = [deriveCard(hex, cursor++), deriveCard(hex, cursor++)];
  let pTotal = handMod10(player);
  let bTotal = handMod10(banker);

  if (pTotal < 8 && bTotal < 8) {
    let playerThird: number | null = null;
    if (pTotal <= 5) {
      const c = deriveCard(hex, cursor++);
      player.push(c);
      playerThird = baccaratVal(c);
      pTotal = handMod10(player);
    }
    const bankerDraws =
      playerThird === null
        ? bTotal <= 5
        : bTotal <= 2 ||
          (bTotal === 3 && playerThird !== 8) ||
          (bTotal === 4 && playerThird >= 2 && playerThird <= 7) ||
          (bTotal === 5 && playerThird >= 4 && playerThird <= 7) ||
          (bTotal === 6 && (playerThird === 6 || playerThird === 7));
    if (bankerDraws) {
      banker.push(deriveCard(hex, cursor++));
      bTotal = handMod10(banker);
    }
  }

  const winner: 'player' | 'banker' | 'tie' = pTotal > bTotal ? 'player' : bTotal > pTotal ? 'banker' : 'tie';
  let multiplier = 0;
  if (winner === betSide) {
    multiplier = betSide === 'player' ? 2.0 : betSide === 'banker' ? 1.95 : 9.0;
  } else if (winner === 'tie' && betSide !== 'tie') {
    multiplier = 1.0; // push on tie
  }
  return { player, banker, playerTotal: pTotal, bankerTotal: bTotal, winner, multiplier };
}

/* 5. Dragon Tower */
const TOWER_LAYOUT = {
  easy: { cols: 4, safe: 3 },
  medium: { cols: 3, safe: 2 },
  hard: { cols: 2, safe: 1 },
  expert: { cols: 3, safe: 1 },
  master: { cols: 4, safe: 1 },
} as const;

export function calcDragonTowerMultiplier(
  difficulty: keyof typeof TOWER_LAYOUT,
  clearedLevels: number,
  houseEdge = 2
): number {
  if (clearedLevels <= 0) return 1.0;
  const { cols, safe } = TOWER_LAYOUT[difficulty];
  const edge = 1 - clamp(houseEdge, 0, 10) / 100;
  return roundTo(edge * (cols / safe) ** clearedLevels, 4);
}

export function deriveDragonTowerRowTraps(hex: string, difficulty: keyof typeof TOWER_LAYOUT, level: number): number[] {
  const { cols, safe } = TOWER_LAYOUT[difficulty];
  const trapsCount = cols - safe;
  const indices = Array.from({ length: cols }, (_, i) => i);
  const traps: number[] = [];
  for (let i = 0; i < trapsCount; i++) {
    const f = hexToNormalizedFloat(hex, level * 5 + i * 2);
    traps.push(indices.splice(Math.floor(f * indices.length), 1)[0]);
  }
  return traps.sort((a, b) => a - b);
}

/* 6. Chicken (lane-by-lane hazard crossing) */
const CHICKEN_SURVIVAL = { easy: 0.85, medium: 0.72, hard: 0.56 } as const;

export function calcChickenMultiplier(difficulty: keyof typeof CHICKEN_SURVIVAL, stepsCleared: number, houseEdge = 1): number {
  if (stepsCleared <= 0) return 1.0;
  const p = CHICKEN_SURVIVAL[difficulty] ** stepsCleared;
  return roundTo((1 - clamp(houseEdge, 0, 10) / 100) / p, 4);
}

export function resolveChickenStep(hex: string, difficulty: keyof typeof CHICKEN_SURVIVAL, stepIndex: number) {
  const f = hexToNormalizedFloat(hex, stepIndex * 3);
  const survived = f < CHICKEN_SURVIVAL[difficulty];
  return { survived, roll: roundTo(f, 4) };
}

/* 7. Packs (tiered mystery card drops) */
export const PACK_DROP_TABLES: Record<'bronze' | 'standard' | 'gold' | 'apex', Array<{ rarity: string; weight: number; mult: number }>> = {
  bronze: [
    { rarity: 'common', weight: 62, mult: 0.4 },
    { rarity: 'uncommon', weight: 26, mult: 1.3 },
    { rarity: 'rare', weight: 9, mult: 3.0 },
    { rarity: 'epic', weight: 2.5, mult: 8.0 },
    { rarity: 'mythic', weight: 0.5, mult: 25 },
  ],
  standard: [
    { rarity: 'common', weight: 68, mult: 0.25 },
    { rarity: 'uncommon', weight: 21, mult: 1.4 },
    { rarity: 'rare', weight: 8, mult: 4.0 },
    { rarity: 'epic', weight: 2.5, mult: 15 },
    { rarity: 'mythic', weight: 0.5, mult: 60 },
  ],
  gold: [
    { rarity: 'common', weight: 74, mult: 0.1 },
    { rarity: 'uncommon', weight: 16, mult: 1.6 },
    { rarity: 'rare', weight: 7, mult: 6.0 },
    { rarity: 'epic', weight: 2.5, mult: 25 },
    { rarity: 'mythic', weight: 0.5, mult: 150 },
  ],
  apex: [
    { rarity: 'common', weight: 80, mult: 0.05 },
    { rarity: 'uncommon', weight: 12, mult: 1.5 },
    { rarity: 'rare', weight: 5, mult: 8.0 },
    { rarity: 'epic', weight: 2.6, mult: 40 },
    { rarity: 'mythic', weight: 0.4, mult: 1000 },
  ],
};

export function openMysteryPack(hex: string, tier: keyof typeof PACK_DROP_TABLES = 'standard', houseEdge = 1) {
  const table = PACK_DROP_TABLES[tier];
  const f = hexToNormalizedFloat(hex, 0) * 100;
  let acc = 0;
  let chosen = table[0];
  for (const item of table) {
    acc += item.weight;
    if (f <= acc) {
      chosen = item;
      break;
    }
  }
  const edge = (100 - clamp(houseEdge, 0, 10)) / 99;
  return { rarity: chosen.rarity, multiplier: roundTo(chosen.mult * edge, 2) };
}

/* 8. Flappy (timed gate checkpoints) */
export function resolveFlappyRun(hex: string, mode: 'normal' | 'turbo' = 'normal', targetGates = 5, houseEdge = 1) {
  const surviveProb = mode === 'turbo' ? 0.68 : 0.78;
  let cleared = 0;
  for (let i = 0; i < 40; i++) {
    if (hexToNormalizedFloat(hex, i * 2) < surviveProb) cleared++;
    else break;
  }
  const won = cleared >= targetGates;
  const multiplier = won ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) / surviveProb ** targetGates, 4) : 0;
  return { clearedGates: cleared, targetGates, won, multiplier };
}

/* 9. Lines (multi-lane probability sliders) */
export function resolveLinesRound(hex: string, laneTargets: number[], houseEdge = 1) {
  const lanes = laneTargets.slice(0, 5).map((t) => clamp(t, 5, 95));
  const rolls = lanes.map((chance, i) => {
    const roll = roundTo(hexToNormalizedFloat(hex, i * 4) * 100, 2);
    return { chance, roll, hit: roll <= chance };
  });
  const combinedProb = lanes.reduce((acc, c) => acc * (c / 100), 1);
  const allHit = rolls.every((r) => r.hit);
  const multiplier = allHit ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) / Math.max(0.0001, combinedProb), 4) : 0;
  return { rolls, allHit, multiplier };
}

/* 10. Blitz (burst streak runner) */
export function resolveBlitzBurst(hex: string, rounds = 5, winChance = 55, houseEdge = 1) {
  const safeRounds = clamp(Math.floor(rounds), 1, 20);
  const p = clamp(winChance, 10, 95) / 100;
  const results = Array.from({ length: safeRounds }, (_, i) => hexToNormalizedFloat(hex, i * 3) < p);
  const wins = results.filter(Boolean).length;
  const stepMult = (1 - clamp(houseEdge, 0, 10) / 100) / p;
  const allWon = wins === safeRounds;
  const multiplier = allWon ? Math.min(500, roundTo(stepMult ** safeRounds, 4)) : 0;
  return { results, wins, totalRounds: safeRounds, won: allWon, multiplier };
}

/* 11. Snakes (twin dice around 12-tile hazard board) */
const SNAKE_HAZARD_COUNTS = { easy: 1, medium: 2, hard: 3, expert: 4, master: 5 } as const;

export function rollSnakesTurn(hex: string, difficulty: keyof typeof SNAKE_HAZARD_COUNTS = 'medium', rollIndex = 0, houseEdge = 2) {
  const d1 = (Math.floor(hexToNormalizedFloat(hex, rollIndex * 4) * 6) % 6) + 1;
  const d2 = (Math.floor(hexToNormalizedFloat(hex, rollIndex * 4 + 2) * 6) % 6) + 1;
  const sum = d1 + d2;
  const hazards = SNAKE_HAZARD_COUNTS[difficulty];
  const tile = (sum - 2) % 12;
  const hitSnake = tile < hazards;
  const safeProb = (12 - hazards) / 12;
  const stepMultiplier = hitSnake ? 0 : roundTo((1 - clamp(houseEdge, 0, 10) / 100) / safeProb, 4);
  return { d1, d2, sum, tile, hitSnake, stepMultiplier };
}

/* 12. Slide (horizontal multiplier tape stopping on target card) */
export function resolveSlideRound(hex: string, targetMultiplier = 2.5, houseEdge = 2) {
  const result = deriveCrashPoint(hex, houseEdge);
  const target = Math.max(1.01, targetMultiplier);
  const won = result >= target;
  return { result, target, won, multiplier: won ? roundTo(target, 2) : 0 };
}

/* 13. Flip (consecutive heads/tails coin flip streak) */
export function resolveFlipStreak(hex: string, calls: Array<'heads' | 'tails'>, houseEdge = 1) {
  const flips = calls.map((call, i) => {
    const landed: 'heads' | 'tails' = hexToNormalizedFloat(hex, i * 2) < 0.5 ? 'heads' : 'tails';
    return { call, landed, won: landed === call };
  });
  const won = flips.every((f) => f.won);
  const multiplier = won ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) * 2 ** calls.length, 4) : 0;
  return { flips, streak: calls.length, won, multiplier };
}

/* 14. Slice (cut targets dodging hazard blades) */
const SLICE_SAFE_PROB = { easy: 0.8, medium: 0.65, hard: 0.45 } as const;

export function resolveSliceWave(hex: string, difficulty: keyof typeof SLICE_SAFE_PROB = 'medium', cuts = 3, houseEdge = 1.5) {
  const safeP = SLICE_SAFE_PROB[difficulty];
  const results = Array.from({ length: clamp(cuts, 1, 12) }, (_, i) => hexToNormalizedFloat(hex, i * 3) < safeP);
  const won = results.every(Boolean);
  const multiplier = won ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) / safeP ** results.length, 4) : 0;
  return { results, won, multiplier };
}

/* 15. Marble Race (5-lane deterministic obstacle race) */
const MARBLES = ['amber', 'crimson', 'orange', 'obsidian', 'ivory'] as const;

export function resolveMarbleRace(hex: string, pick: (typeof MARBLES)[number] = 'amber', houseEdge = 2.5) {
  const scores = MARBLES.map((name, i) => ({
    name,
    score: hexToNormalizedFloat(hex, i * 4),
  })).sort((a, b) => b.score - a.score);
  const winner = scores[0].name;
  const won = winner === pick;
  const fairOdds = MARBLES.length * (1 - clamp(houseEdge, 0, 10) / 100);
  return { order: scores.map((s) => s.name), winner, won, multiplier: won ? roundTo(fairOdds, 2) : 0 };
}

/* 16. Moles (9-hole grid hazards) */
export function resolveMolesRound(hex: string, hazards = 2, picks: number[] = [0], houseEdge = 1) {
  const totalHoles = 9;
  const hCount = clamp(Math.floor(hazards), 1, 6);
  const pool = Array.from({ length: totalHoles }, (_, i) => i);
  const traps: number[] = [];
  for (let i = 0; i < hCount; i++) {
    const f = hexToNormalizedFloat(hex, i * 3);
    traps.push(pool.splice(Math.floor(f * pool.length), 1)[0]);
  }
  const trapSet = new Set(traps);
  const uniquePicks = Array.from(new Set(picks.filter((p) => p >= 0 && p < totalHoles)));
  const hitTrap = uniquePicks.some((p) => trapSet.has(p));
  let prob = 1;
  for (let i = 0; i < uniquePicks.length; i++) {
    prob *= (totalHoles - hCount - i) / (totalHoles - i);
  }
  const multiplier = hitTrap || prob <= 0 ? 0 : roundTo((1 - clamp(houseEdge, 0, 10) / 100) / prob, 4);
  return { traps: traps.sort((a, b) => a - b), hitTrap, multiplier };
}

/* 17. Cash Hunt (shuffled multiplier wall) */
export function resolveCashHuntWall(hex: string, boardSize: '4x4' | '5x5' | '6x6' = '5x5', pickIndex = 0, houseEdge = 2) {
  const dim = boardSize === '4x4' ? 4 : boardSize === '6x6' ? 6 : 5;
  const count = dim * dim;
  const baseValues = Array.from({ length: count }, (_, i) => {
    const pct = i / count;
    if (pct < 0.45) return 0.2;
    if (pct < 0.72) return 0.8;
    if (pct < 0.9) return 1.8;
    if (pct < 0.96) return 4.0;
    return 10.0;
  });
  const mean = baseValues.reduce((a, b) => a + b, 0) / count;
  const scale = (1 - clamp(houseEdge, 0, 10) / 100) / mean;
  const wall = baseValues.map((v) => roundTo(v * scale, 2));
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(hexToNormalizedFloat(hex, i * 2) * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  const idx = clamp(Math.floor(pickIndex), 0, count - 1);
  return { wall, pickedIndex: idx, multiplier: wall[idx] };
}

/* 18. Pump (pressure chamber burst threshold) */
const PUMP_MAX = { easy: 24, medium: 20, hard: 16, expert: 12 } as const;

export function resolvePumpThreshold(hex: string, difficulty: keyof typeof PUMP_MAX = 'medium', targetPumps = 4, houseEdge = 2) {
  const maxPumps = PUMP_MAX[difficulty];
  const f = hexToNormalizedFloat(hex, 0);
  const popAt = Math.min(maxPumps, Math.max(1, Math.floor(f * maxPumps) + 1));
  const target = clamp(Math.floor(targetPumps), 1, maxPumps - 1);
  const survived = target < popAt;
  const surviveProb = (maxPumps - target) / maxPumps;
  const multiplier = survived ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) / surviveProb, 4) : 0;
  return { popAt, targetPumps: target, survived, multiplier };
}

/* 19. Russian Roulette (6-slot cylinder, 1..5 live chambers) */
export function resolveRussianRoulette(hex: string, bullets = 1, houseEdge = 1) {
  const b = clamp(Math.floor(bullets), 1, 5);
  const chamber = Math.floor(hexToNormalizedFloat(hex, 0) * 6) % 6;
  const survived = chamber >= b;
  const multiplier = survived ? roundTo(((100 - clamp(houseEdge, 0, 10)) / 100) * (6 / (6 - b)), 4) : 0;
  return { chamber, bullets: b, survived, multiplier };
}

/* 20. Darts (concentric polar rings) */
export const DARTS_RINGS = {
  easy: [
    { maxR: 0.14, mult: 5.0 },
    { maxR: 0.35, mult: 2.0 },
    { maxR: 0.65, mult: 1.1 },
    { maxR: 1.0, mult: 0.5 },
  ],
  medium: [
    { maxR: 0.1, mult: 16.0 },
    { maxR: 0.28, mult: 3.5 },
    { maxR: 0.58, mult: 1.2 },
    { maxR: 1.0, mult: 0.25 },
  ],
  hard: [
    { maxR: 0.08, mult: 50.0 },
    { maxR: 0.22, mult: 6.0 },
    { maxR: 0.5, mult: 1.0 },
    { maxR: 1.0, mult: 0.1 },
  ],
  expert: [
    { maxR: 0.05, mult: 250.0 },
    { maxR: 0.16, mult: 12.0 },
    { maxR: 0.4, mult: 0.8 },
    { maxR: 1.0, mult: 0.0 },
  ],
} as const;

export function resolveDartThrow(hex: string, difficulty: keyof typeof DARTS_RINGS = 'medium', houseEdge = 2) {
  const r = Math.sqrt(hexToNormalizedFloat(hex, 0));
  const angleDeg = roundTo(hexToNormalizedFloat(hex, 4) * 360, 1);
  const rings = DARTS_RINGS[difficulty];
  const hit = rings.find((ring) => r <= ring.maxR) || rings[rings.length - 1];
  const edge = (100 - clamp(houseEdge, 0, 10)) / 98;
  return { radius: roundTo(r, 4), angleDeg, multiplier: roundTo(hit.mult * edge, 2) };
}

/* 21. Dragon Slayer (shield break roll) */
const SLAYER_STANCES = { safe: 0.78, balanced: 0.5, critical: 0.2 } as const;

export function resolveDragonSlayer(hex: string, stance: keyof typeof SLAYER_STANCES = 'balanced', houseEdge = 1.5) {
  const hitChance = SLAYER_STANCES[stance];
  const roll = hexToNormalizedFloat(hex, 0);
  const won = roll < hitChance;
  const multiplier = won ? roundTo((1 - clamp(houseEdge, 0, 10) / 100) / hitChance, 4) : 0;
  return { roll: roundTo(roll, 4), hitChance, won, multiplier };
}

/* 22. Rock Paper Scissors */
const RPS_CHOICES = ['rock', 'paper', 'scissors'] as const;

export function resolveRpsRound(hex: string, playerThrow: (typeof RPS_CHOICES)[number], houseEdge = 1) {
  const houseThrow = RPS_CHOICES[Math.floor(hexToNormalizedFloat(hex, 0) * 3) % 3];
  if (playerThrow === houseThrow) {
    return { playerThrow, houseThrow, outcome: 'draw' as const, multiplier: 1.0 };
  }
  const won =
    (playerThrow === 'rock' && houseThrow === 'scissors') ||
    (playerThrow === 'paper' && houseThrow === 'rock') ||
    (playerThrow === 'scissors' && houseThrow === 'paper');
  const winMult = roundTo(2 * (1 - clamp(houseEdge, 0, 10) / 100), 2);
  return {
    playerThrow,
    houseThrow,
    outcome: won ? ('win' as const) : ('loss' as const),
    multiplier: won ? winMult : 0,
  };
}

/* 23. Trenball (Red <2x, Green >=2x, Moon >=10x derived from Crash point) */
export function resolveTrenballRound(hex: string, bucket: 'red' | 'green' | 'moon', houseEdge = 1) {
  const crashPoint = deriveCrashPoint(hex, houseEdge);
  const outcome: 'red' | 'green' | 'moon' = crashPoint >= 10 ? 'moon' : crashPoint >= 2 ? 'green' : 'red';
  const won = bucket === 'moon' ? crashPoint >= 10 : bucket === 'green' ? crashPoint >= 2 : crashPoint < 2;
  const multiplier = won ? (bucket === 'red' ? 1.96 : bucket === 'green' ? 2.0 : 10.0) : 0;
  return { crashPoint, outcome, won, multiplier };
}

/* 24. Dragon Tiger (single-card showdown, 50% push on tie) */
export function resolveDragonTigerRound(hex: string, side: 'dragon' | 'tiger' | 'tie') {
  const dragon = deriveCard(hex, 0);
  const tiger = deriveCard(hex, 4);
  const winner: 'dragon' | 'tiger' | 'tie' =
    dragon.rank > tiger.rank ? 'dragon' : tiger.rank > dragon.rank ? 'tiger' : 'tie';
  let multiplier = 0;
  if (winner === side) {
    multiplier = side === 'tie' ? 11.0 : 2.0;
  } else if (winner === 'tie' && side !== 'tie') {
    multiplier = 0.5;
  }
  return { dragon, tiger, winner, multiplier };
}
