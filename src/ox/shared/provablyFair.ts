import {
  CASES_TIERS,
  DARTS_RINGS,
  DIAMONDS_PAYTABLE,
  KENO_PAYTABLE,
  PLINKO_MULTIPLIERS,
  RiskLevel,
  SLOT_THEMES,
  TAROT_ARCANA,
  TOWER_CONFIG,
  TowerDifficulty,
  VIDEO_POKER_PAYTABLE,
  getWheelMultipliers,
} from './payouts.ts';

/**
 * Pure HMAC-SHA256 byte generator abstraction so the exact same provably fair
 * algorithms run on both Node.js (`crypto.createHmac`) and the browser verifier
 * (`crypto.subtle` or pure JS SHA-256).
 */
export type HmacHexFn = (key: string, message: string) => string;

export interface Card {
  rank: number; // 2..14 (14 = A)
  suit: 'S' | 'H' | 'D' | 'C';
  label: string;
}

const RANK_LABELS: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

const SUITS: Card['suit'][] = ['S', 'H', 'D', 'C'];

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ rank, suit, label: RANK_LABELS[rank] });
    }
  }
  return deck;
}

/**
 * Derive an arbitrary number of uniform floats in [0, 1) from
 * HMAC_SHA256(serverSeed, `${clientSeed}:${nonce}:${cursor}`).
 */
export function deriveFloats(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  count: number
): number[] {
  const floats: number[] = [];
  let cursor = 0;

  while (floats.length < count) {
    const hex = hmacHex(serverSeed, `${clientSeed}:${nonce}:${cursor}`);
    for (let i = 0; i < 64 && floats.length < count; i += 8) {
      const b0 = parseInt(hex.slice(i, i + 2), 16);
      const b1 = parseInt(hex.slice(i + 2, i + 4), 16);
      const b2 = parseInt(hex.slice(i + 4, i + 6), 16);
      const b3 = parseInt(hex.slice(i + 6, i + 8), 16);
      const float = b0 / 256 + b1 / 65536 + b2 / 16777216 + b3 / 4294967296;
      floats.push(float);
    }
    cursor += 1;
  }

  return floats;
}

export function deriveSeedHashHex(hmacHex: HmacHexFn, serverSeed: string, clientSeed: string, nonce: number): string {
  return hmacHex(serverSeed, `${clientSeed}:${nonce}:0`);
}

export function rollDiceResult(hmacHex: HmacHexFn, serverSeed: string, clientSeed: string, nonce: number): number {
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  return Math.floor(f * 10001) / 100; // 0.00 to 100.00
}

export function rollLimboResult(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  houseEdge = 0.01
): number {
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  const floatPoint = Math.max(f, 1e-7);
  const result = (1 - houseEdge) / floatPoint;
  return Math.max(1.0, Math.min(1000000, Math.floor(result * 100) / 100));
}

export function generateCrashPoint(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  houseEdge = 0.01
): number {
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  if (f < houseEdge) return 1.0;
  const raw = (1 - houseEdge) / Math.max(f, 1e-7);
  return Math.max(1.0, Math.min(100000, Math.floor(raw * 100) / 100));
}

export function generateSlideResult(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): number {
  return generateCrashPoint(hmacHex, serverSeed, clientSeed, nonce, 0.02);
}

export function generateMinesGrid(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  minesCount: number
): number[] {
  const clamped = Math.max(1, Math.min(24, Math.floor(minesCount)));
  const positions = Array.from({ length: 25 }, (_, i) => i);
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, clamped);
  const mines: number[] = [];

  for (let i = 0; i < clamped; i++) {
    const idx = Math.floor(floats[i] * positions.length);
    mines.push(positions[idx]);
    positions.splice(idx, 1);
  }
  return mines.sort((a, b) => a - b);
}

export function generatePlinkoPath(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  rows: number,
  risk: RiskLevel
): { path: number[]; bucket: number; multiplier: number } {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, rows);
  const path: number[] = floats.map((f) => (f < 0.5 ? 0 : 1));
  const bucket = path.reduce<number>((sum, dir) => sum + dir, 0);
  const rowTable = PLINKO_MULTIPLIERS[risk][rows] ?? PLINKO_MULTIPLIERS.medium[12];
  return {
    path,
    bucket,
    multiplier: rowTable[bucket] ?? 1,
  };
}

export function generateKenoDraw(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): number[] {
  const pool = Array.from({ length: 40 }, (_, i) => i + 1);
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 10);
  const drawn: number[] = [];
  for (let i = 0; i < 10; i++) {
    const idx = Math.floor(floats[i] * pool.length);
    drawn.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return drawn.sort((a, b) => a - b);
}

export function evaluateKeno(
  picks: number[],
  drawn: number[],
  risk: RiskLevel | 'classic'
): { matches: number[]; multiplier: number } {
  const drawSet = new Set(drawn);
  const matches = picks.filter((n) => drawSet.has(n));
  const table = KENO_PAYTABLE[risk][picks.length] ?? [0];
  return {
    matches,
    multiplier: table[matches.length] ?? 0,
  };
}

export function generateTowerRows(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  difficulty: TowerDifficulty
): number[][] {
  const cfg = TOWER_CONFIG[difficulty];
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, cfg.rows * cfg.minesPerRow);
  const rows: number[][] = [];
  let fi = 0;
  for (let r = 0; r < cfg.rows; r++) {
    const pool = Array.from({ length: cfg.cols }, (_, i) => i);
    const mines: number[] = [];
    for (let m = 0; m < cfg.minesPerRow; m++) {
      const idx = Math.floor(floats[fi++] * pool.length);
      mines.push(pool[idx]);
      pool.splice(idx, 1);
    }
    rows.push(mines.sort((a, b) => a - b));
  }
  return rows;
}

export function generateWheelSpin(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  segments: number,
  risk: RiskLevel
): { index: number; multiplier: number; multipliers: number[] } {
  const multipliers = getWheelMultipliers(segments, risk);
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  const index = Math.floor(f * segments);
  return { index, multiplier: multipliers[index], multipliers };
}

export function generateRouletteNumber(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): number {
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  return Math.floor(f * 37); // 0..36
}

export function shuffleDeck(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  deckCount = 1
): Card[] {
  const deck: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    deck.push(...createStandardDeck());
  }
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, deck.length);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(floats[i] * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function evaluateBlackjackHand(cards: Card[]): { value: number; isSoft: boolean; isBlackjack: boolean; isBust: boolean } {
  let value = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 14) {
      value += 11;
      aces += 1;
    } else if (c.rank >= 11) {
      value += 10;
    } else {
      value += c.rank;
    }
  }
  while (value > 21 && aces > 0) {
    value -= 10;
    aces -= 1;
  }
  return {
    value,
    isSoft: aces > 0,
    isBlackjack: cards.length === 2 && value === 21,
    isBust: value > 21,
  };
}

export function evaluateBaccaratCardValue(card: Card): number {
  if (card.rank === 14) return 1;
  if (card.rank >= 10) return 0;
  return card.rank;
}

export function playBaccaratRound(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): {
  playerCards: Card[];
  bankerCards: Card[];
  playerTotal: number;
  bankerTotal: number;
  winner: 'player' | 'banker' | 'tie';
} {
  const deck = shuffleDeck(hmacHex, serverSeed, clientSeed, nonce, 8);
  const playerCards = [deck[0], deck[2]];
  const bankerCards = [deck[1], deck[3]];
  let cursor = 4;

  const total = (hand: Card[]) => hand.reduce((s, c) => s + evaluateBaccaratCardValue(c), 0) % 10;
  let pTotal = total(playerCards);
  let bTotal = total(bankerCards);

  if (pTotal < 8 && bTotal < 8) {
    let playerThird: Card | null = null;
    if (pTotal <= 5) {
      playerThird = deck[cursor++];
      playerCards.push(playerThird);
      pTotal = total(playerCards);
    }

    if (!playerThird) {
      if (bTotal <= 5) {
        bankerCards.push(deck[cursor++]);
        bTotal = total(bankerCards);
      }
    } else {
      const p3 = evaluateBaccaratCardValue(playerThird);
      const draw =
        bTotal <= 2 ||
        (bTotal === 3 && p3 !== 8) ||
        (bTotal === 4 && p3 >= 2 && p3 <= 7) ||
        (bTotal === 5 && p3 >= 4 && p3 <= 7) ||
        (bTotal === 6 && (p3 === 6 || p3 === 7));
      if (draw) {
        bankerCards.push(deck[cursor++]);
        bTotal = total(bankerCards);
      }
    }
  }

  const winner = pTotal > bTotal ? 'player' : bTotal > pTotal ? 'banker' : 'tie';
  return { playerCards, bankerCards, playerTotal: pTotal, bankerTotal: bTotal, winner };
}

export function evaluateVideoPokerHand(cards: Card[]): { hand: keyof typeof VIDEO_POKER_PAYTABLE; label: string; multiplier: number } {
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  const suits = cards.map((c) => c.suit);
  const isFlush = suits.every((s) => s === suits[0]);

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const freq = Array.from(counts.values()).sort((a, b) => b - a);

  const uniqueRanks = Array.from(new Set(ranks));
  const isWheel = uniqueRanks.join(',') === '2,3,4,5,14';
  const isStraight =
    uniqueRanks.length === 5 && (ranks[4] - ranks[0] === 4 || isWheel);

  let hand: keyof typeof VIDEO_POKER_PAYTABLE = 'none';
  if (isFlush && isStraight && ranks[0] === 10 && ranks[4] === 14) hand = 'royal_flush';
  else if (isFlush && isStraight) hand = 'straight_flush';
  else if (freq[0] === 4) hand = 'four_of_a_kind';
  else if (freq[0] === 3 && freq[1] === 2) hand = 'full_house';
  else if (isFlush) hand = 'flush';
  else if (isStraight) hand = 'straight';
  else if (freq[0] === 3) hand = 'three_of_a_kind';
  else if (freq[0] === 2 && freq[1] === 2) hand = 'two_pair';
  else if (freq[0] === 2) {
    const pairRank = Array.from(counts.entries()).find(([, c]) => c === 2)?.[0] ?? 0;
    if (pairRank >= 11) hand = 'jacks_or_better';
  }

  return { hand, ...VIDEO_POKER_PAYTABLE[hand] };
}

export const DIAMOND_COLORS = ['green', 'purple', 'yellow', 'red', 'cyan', 'pink', 'blue'] as const;

export function generateDiamondsHand(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): { gems: string[]; hand: keyof typeof DIAMONDS_PAYTABLE; label: string; multiplier: number } {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 5);
  const gems = floats.map((f) => DIAMOND_COLORS[Math.floor(f * DIAMOND_COLORS.length)]);
  const counts = new Map<string, number>();
  for (const g of gems) counts.set(g, (counts.get(g) ?? 0) + 1);
  const freq = Array.from(counts.values()).sort((a, b) => b - a);

  let hand: keyof typeof DIAMONDS_PAYTABLE = 'no_match';
  if (freq[0] === 5) hand = 'five_of_a_kind';
  else if (freq[0] === 4) hand = 'four_of_a_kind';
  else if (freq[0] === 3 && freq[1] === 2) hand = 'full_house';
  else if (freq[0] === 3) hand = 'three_of_a_kind';
  else if (freq[0] === 2 && freq[1] === 2) hand = 'two_pair';
  else if (freq[0] === 2) hand = 'one_pair';

  return { gems, hand, label: DIAMONDS_PAYTABLE[hand].label, multiplier: DIAMONDS_PAYTABLE[hand].multiplier };
}

export function generateDartsThrow(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  risk: RiskLevel
): { angle: number; radius: number; ringName: string; multiplier: number } {
  const [fAngle, fRadius] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 2);
  const angle = fAngle * Math.PI * 2;
  const radius = Math.sqrt(fRadius); // uniform disk distribution
  const ring = DARTS_RINGS.find((r) => radius >= r.min && radius < r.max) ?? DARTS_RINGS[DARTS_RINGS.length - 1];
  return {
    angle,
    radius: Math.min(0.96, radius),
    ringName: ring.name,
    multiplier: ring.multipliers[risk],
  };
}

export function generateCasesOpen(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  risk: RiskLevel
): { item: (typeof CASES_TIERS)['low']['items'][number]; roll: number } {
  const items = CASES_TIERS[risk].items;
  const totalWeight = items.reduce((s, it) => s + it.weight, 0);
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  const roll = f * totalWeight;
  let acc = 0;
  for (const item of items) {
    acc += item.weight;
    if (roll <= acc) return { item, roll };
  }
  return { item: items[items.length - 1], roll };
}

export function generateTarotDraw(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): { cards: { name: string; numeral: string; mult: number; color: string }[]; multiplier: number } {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 3);
  const cards = floats.map((f) => TAROT_ARCANA[Math.floor(f * TAROT_ARCANA.length)]);
  const avg = (cards[0].mult + cards[1].mult + cards[2].mult) / 3;
  const hasZero = cards.some((c) => c.mult === 0);
  const multiplier = hasZero ? 0 : Math.floor(avg * 0.68 * 100) / 100;
  return { cards, multiplier };
}

export function generatePacksOpen(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): { cards: { name: string; rarity: string; mult: number; color: string }[]; multiplier: number } {
  const pool = [
    { name: 'Iron Crest', rarity: 'Common', mult: 0.05, weight: 46, color: '#64748b' },
    { name: 'Bronze Sigil', rarity: 'Common', mult: 0.15, weight: 28, color: '#b45309' },
    { name: 'Silver Foil', rarity: 'Uncommon', mult: 0.45, weight: 15, color: '#94a3b8' },
    { name: 'Holo Dragon', rarity: 'Rare', mult: 1.5, weight: 7, color: '#38bdf8' },
    { name: 'Mythic Phoenix', rarity: 'Epic', mult: 8, weight: 3.2, color: '#a855f7' },
    { name: 'Crown 1/1', rarity: 'Legendary', mult: 75, weight: 0.8, color: '#f7c948' },
  ];
  const totalWeight = pool.reduce((s, p) => s + p.weight, 0);
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 5);
  const cards = floats.map((f) => {
    const target = f * totalWeight;
    let acc = 0;
    for (const p of pool) {
      acc += p.weight;
      if (target <= acc) return { name: p.name, rarity: p.rarity, mult: p.mult, color: p.color };
    }
    return { name: pool[0].name, rarity: pool[0].rarity, mult: pool[0].mult, color: pool[0].color };
  });
  const totalMult = Math.floor(cards.reduce((s, c) => s + c.mult, 0) * 100) / 100;
  return { cards, multiplier: totalMult };
}

export function generateSlotSpin(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  slug: 'tome-of-life' | 'scarab-spin' | 'blue-samurai'
): {
  grid: string[][]; // 5 reels x 3 rows
  winningLines: { line: number; symbol: string; count: number; payout: number }[];
  multiplier: number;
} {
  const theme = SLOT_THEMES[slug];
  const totalWeight = theme.symbols.reduce((s, sym) => s + sym.weight, 0);
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 15);
  const grid: string[][] = [];
  let idx = 0;
  for (let reel = 0; reel < 5; reel++) {
    const col: string[] = [];
    for (let row = 0; row < 3; row++) {
      const target = floats[idx++] * totalWeight;
      let acc = 0;
      let picked = theme.symbols[theme.symbols.length - 1].id;
      for (const sym of theme.symbols) {
        acc += sym.weight;
        if (target <= acc) {
          picked = sym.id;
          break;
        }
      }
      col.push(picked);
    }
    grid.push(col);
  }

  // 5 clear horizontal & diagonal paylines
  const paylines = [
    [1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0],
    [2, 2, 2, 2, 2],
    [0, 1, 2, 1, 0],
    [2, 1, 0, 1, 2],
  ];
  const wildId = theme.symbols.find((s) => s.isWild)?.id;
  const symMap = Object.fromEntries(theme.symbols.map((s) => [s.id, s]));
  const winningLines: { line: number; symbol: string; count: number; payout: number }[] = [];

  for (let li = 0; li < paylines.length; li++) {
    const lineRows = paylines[li];
    const lineSyms = lineRows.map((row, reel) => grid[reel][row]);
    const baseSym = lineSyms.find((id) => id !== wildId) ?? lineSyms[0];
    let count = 0;
    for (const s of lineSyms) {
      if (s === baseSym || s === wildId) count++;
      else break;
    }
    if (count >= 3) {
      const meta = symMap[baseSym];
      const linePay = count === 5 ? meta.pay5 : count === 4 ? meta.pay4 : meta.pay3;
      const mult = Math.round((linePay / 5) * 100) / 100;
      winningLines.push({ line: li, symbol: baseSym, count, payout: mult });
    }
  }

  const multiplier = Math.round(winningLines.reduce((s, w) => s + w.payout, 0) * 100) / 100;
  return { grid, winningLines, multiplier };
}

export function generateBarsResult(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  picks: number[],
  risk: RiskLevel
): { safeTiles: number[]; hitTiles: number[]; multiplier: number; win: boolean } {
  const bombCount = risk === 'low' ? 6 : risk === 'medium' ? 12 : 18;
  const pool = Array.from({ length: 30 }, (_, i) => i);
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, bombCount);
  const bombs = new Set<number>();
  for (let i = 0; i < bombCount; i++) {
    const idx = Math.floor(floats[i] * pool.length);
    bombs.add(pool[idx]);
    pool.splice(idx, 1);
  }
  const safeTiles = Array.from({ length: 30 }, (_, i) => i).filter((t) => !bombs.has(t));
  const hitTiles = picks.filter((p) => bombs.has(p));
  const win = picks.length > 0 && hitTiles.length === 0;
  const base = (30 / (30 - bombCount));
  const multiplier = win ? Math.floor(Math.pow(base, picks.length) * 0.98 * 100) / 100 : 0;
  return { safeTiles, hitTiles, multiplier, win };
}

export function generatePumpBust(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  risk: RiskLevel
): number {
  const edge = risk === 'low' ? 0.04 : risk === 'medium' ? 0.1 : 0.22;
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 15);
  for (let i = 0; i < floats.length; i++) {
    if (floats[i] < edge) return i; // pops on pump (i + 1)
  }
  return 15;
}

export function generateChickenRoad(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  risk: RiskLevel
): boolean[] {
  const failProb = risk === 'low' ? 0.05 : risk === 'medium' ? 0.14 : 0.29;
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 12);
  return floats.map((f) => f >= failProb); // true = safe lane
}

export function generateCoinFlipSeries(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  count = 20
): ('heads' | 'tails')[] {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, count);
  return floats.map((f) => (f < 0.5 ? 'heads' : 'tails'));
}

export function generateRpsSeries(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  count = 15
): ('rock' | 'paper' | 'scissors')[] {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, count);
  const moves: ('rock' | 'paper' | 'scissors')[] = ['rock', 'paper', 'scissors'];
  return floats.map((f) => moves[Math.floor(f * 3)]);
}

export function generateMolesBoard(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  trapsCount = 3
): number[] {
  const pool = Array.from({ length: 9 }, (_, i) => i);
  const clamped = Math.max(1, Math.min(8, trapsCount));
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, clamped);
  const traps: number[] = [];
  for (let i = 0; i < clamped; i++) {
    const idx = Math.floor(floats[i] * pool.length);
    traps.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return traps.sort((a, b) => a - b);
}

export function generateDrillMaxDepth(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): number {
  const [f] = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, 1);
  const raw = 0.98 / Math.max(f, 1e-7);
  return Math.max(1.0, Math.min(5000, Math.floor(raw * 100) / 100));
}

export function generateSnakesRolls(
  hmacHex: HmacHexFn,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  count = 20
): [number, number][] {
  const floats = deriveFloats(hmacHex, serverSeed, clientSeed, nonce, count * 2);
  const rolls: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    rolls.push([
      Math.floor(floats[i * 2] * 6) + 1,
      Math.floor(floats[i * 2 + 1] * 6) + 1,
    ]);
  }
  return rolls;
}
