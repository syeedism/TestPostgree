export type RiskLevel = 'low' | 'medium' | 'high';
export type TowerDifficulty = 'easy' | 'medium' | 'hard' | 'expert' | 'master';

export const PLINKO_ROWS = [8, 9, 10, 11, 12, 13, 14, 15, 16] as const;

export const PLINKO_MULTIPLIERS: Record<RiskLevel, Record<number, number[]>> = {
  low: {
    8: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
    9: [5.6, 2, 1.6, 1, 0.7, 0.7, 1, 1.6, 2, 5.6],
    10: [8.9, 3, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 3, 8.9],
    11: [8.4, 3, 1.9, 1.3, 1, 0.7, 0.7, 1, 1.3, 1.9, 3, 8.4],
    12: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    13: [8.1, 4, 3, 1.9, 1.2, 0.9, 0.7, 0.7, 0.9, 1.2, 1.9, 3, 4, 8.1],
    14: [7.1, 4, 1.9, 1.4, 1.3, 1.1, 1, 0.5, 1, 1.1, 1.3, 1.4, 1.9, 4, 7.1],
    15: [15, 8, 3, 2, 1.5, 1.1, 1, 0.7, 0.7, 1, 1.1, 1.5, 2, 3, 8, 15],
    16: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 1.4, 2, 9, 16],
  },
  medium: {
    8: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    9: [18, 4, 1.7, 0.9, 0.5, 0.5, 0.9, 1.7, 4, 18],
    10: [22, 5, 2, 1.4, 0.6, 0.4, 0.6, 1.4, 2, 5, 22],
    11: [24, 6, 3, 1.8, 0.7, 0.5, 0.5, 0.7, 1.8, 3, 6, 24],
    12: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    13: [43, 13, 6, 3, 1.3, 0.7, 0.4, 0.4, 0.7, 1.3, 3, 6, 13, 43],
    14: [58, 15, 7, 4, 1.9, 1, 0.5, 0.2, 0.5, 1, 1.9, 4, 7, 15, 58],
    15: [88, 18, 11, 5, 3, 1.3, 0.5, 0.3, 0.3, 0.5, 1.3, 3, 5, 11, 18, 88],
    16: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110],
  },
  high: {
    8: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
    9: [43, 7, 2, 0.6, 0.2, 0.2, 0.6, 2, 7, 43],
    10: [76, 10, 3, 0.9, 0.3, 0.2, 0.3, 0.9, 3, 10, 76],
    11: [120, 14, 5.2, 1.4, 0.4, 0.2, 0.2, 0.4, 1.4, 5.2, 14, 120],
    12: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
    13: [260, 37, 11, 4, 1, 0.2, 0.2, 0.2, 0.2, 1, 4, 11, 37, 260],
    14: [420, 56, 18, 5, 1.9, 0.3, 0.2, 0.2, 0.2, 0.3, 1.9, 5, 18, 56, 420],
    15: [620, 83, 27, 8, 3, 0.5, 0.2, 0.2, 0.2, 0.2, 0.5, 3, 8, 27, 83, 620],
    16: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000],
  },
};

export function getMinesMultiplier(mines: number, gemsRevealed: number, houseEdge = 0.01): number {
  if (gemsRevealed <= 0) return 1;
  const total = 25;
  const safe = total - mines;
  if (gemsRevealed > safe) return 0;
  let prob = 1;
  for (let i = 0; i < gemsRevealed; i++) {
    prob *= (safe - i) / (total - i);
  }
  const raw = (1 - houseEdge) / prob;
  return Math.max(1, Math.floor(raw * 10000) / 10000);
}

export function getDiceMultiplier(winChance: number, houseEdge = 0.01): number {
  const clamped = Math.max(0.01, Math.min(98, winChance));
  return Math.floor(((100 - houseEdge * 100) / clamped) * 10000) / 10000;
}

export const TOWER_CONFIG: Record<TowerDifficulty, { cols: number; minesPerRow: number; rows: number; multipliers: number[] }> = {
  easy: { cols: 4, minesPerRow: 1, rows: 9, multipliers: [1.31, 1.74, 2.32, 3.1, 4.13, 5.51, 7.34, 9.79, 13.05] },
  medium: { cols: 3, minesPerRow: 1, rows: 9, multipliers: [1.47, 2.21, 3.31, 4.96, 7.44, 11.16, 16.74, 25.11, 37.67] },
  hard: { cols: 2, minesPerRow: 1, rows: 9, multipliers: [1.96, 3.92, 7.84, 15.68, 31.36, 62.72, 125.44, 250.88, 501.76] },
  expert: { cols: 3, minesPerRow: 2, rows: 9, multipliers: [2.94, 8.82, 26.46, 79.38, 238.14, 714.42, 2143.26, 6429.78, 19289.34] },
  master: { cols: 4, minesPerRow: 3, rows: 9, multipliers: [3.92, 15.68, 62.72, 250.88, 1003.52, 4014.08, 16056.32, 64225.28, 256901.12] },
};

export const KENO_PAYTABLE: Record<RiskLevel | 'classic', Record<number, number[]>> = {
  classic: {
    1: [0, 3.96],
    2: [0, 1.8, 5.1],
    3: [0, 0, 2.8, 50],
    4: [0, 0, 1.7, 10, 100],
    5: [0, 0, 1.4, 4, 14, 390],
    6: [0, 0, 0, 3, 9, 180, 710],
    7: [0, 0, 0, 2, 7, 30, 400, 800],
    8: [0, 0, 0, 2, 4, 11, 67, 400, 900],
    9: [0, 0, 0, 2, 2.5, 5, 15, 100, 500, 1000],
    10: [0, 0, 0, 1.6, 2, 4, 7, 26, 100, 500, 1000],
  },
  low: {
    1: [0.7, 1.85],
    2: [0, 2, 3.8],
    3: [0, 1.1, 1.38, 26],
    4: [0, 0, 2.2, 7.9, 90],
    5: [0, 0, 1.5, 4.2, 13, 300],
    6: [0, 0, 1.1, 2, 6.2, 100, 700],
    7: [0, 0, 1.1, 1.6, 3.5, 15, 225, 700],
    8: [0, 0, 1.1, 1.5, 2, 5.5, 39, 100, 800],
    9: [0, 0, 1.1, 1.3, 1.7, 2.5, 7.5, 50, 250, 1000],
    10: [0, 0, 1.1, 1.2, 1.3, 1.8, 3.5, 13, 50, 250, 1000],
  },
  medium: {
    1: [0.4, 2.75],
    2: [0, 1.8, 5.1],
    3: [0, 0, 2.8, 50],
    4: [0, 0, 1.7, 10, 100],
    5: [0, 0, 1.4, 4, 14, 390],
    6: [0, 0, 0, 3, 9, 180, 710],
    7: [0, 0, 0, 2, 7, 30, 400, 800],
    8: [0, 0, 0, 2, 4, 11, 67, 400, 900],
    9: [0, 0, 0, 2, 2.5, 5, 15, 100, 500, 1000],
    10: [0, 0, 0, 1.6, 2, 4, 7, 26, 100, 500, 1000],
  },
  high: {
    1: [0, 3.96],
    2: [0, 0, 17.1],
    3: [0, 0, 0, 81.5],
    4: [0, 0, 0, 10, 259],
    5: [0, 0, 0, 4.5, 48, 450],
    6: [0, 0, 0, 0, 11, 350, 710],
    7: [0, 0, 0, 0, 7, 90, 400, 800],
    8: [0, 0, 0, 0, 5, 20, 270, 600, 900],
    9: [0, 0, 0, 0, 4, 11, 56, 500, 800, 1000],
    10: [0, 0, 0, 0, 3.5, 8, 13, 63, 500, 800, 1000],
  },
};

export const WHEEL_SEGMENTS: Record<RiskLevel, { multipliers: number[]; colors: string[] }> = {
  low: {
    multipliers: [1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0],
    colors: ['#10d473', '#cbd5e1', '#cbd5e1', '#cbd5e1', '#334155', '#cbd5e1', '#cbd5e1', '#cbd5e1', '#cbd5e1', '#334155'],
  },
  medium: {
    multipliers: [0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 3],
    colors: ['#334155', '#cbd5e1', '#334155', '#10d473', '#334155', '#f7c948', '#334155', '#10d473', '#334155', '#a855f7'],
  },
  high: {
    multipliers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 9.9],
    colors: ['#334155', '#334155', '#334155', '#334155', '#334155', '#334155', '#334155', '#334155', '#334155', '#f04856'],
  },
};

export function getWheelMultipliers(segments: number, risk: RiskLevel): number[] {
  const base = WHEEL_SEGMENTS[risk].multipliers;
  if (risk === 'high') {
    const arr = Array(segments).fill(0);
    arr[segments - 1] = Number((segments * 0.99).toFixed(2));
    return arr;
  }
  const arr: number[] = [];
  for (let i = 0; i < segments; i++) {
    arr.push(base[i % base.length]);
  }
  return arr;
}

export const DIAMONDS_PAYTABLE: Record<string, { label: string; multiplier: number; color: string }> = {
  five_of_a_kind: { label: 'Five of a Kind', multiplier: 50, color: '#f7c948' },
  four_of_a_kind: { label: 'Four of a Kind', multiplier: 5, color: '#a855f7' },
  full_house: { label: 'Full House', multiplier: 4, color: '#38bdf8' },
  three_of_a_kind: { label: 'Three of a Kind', multiplier: 3, color: '#10d473' },
  two_pair: { label: 'Two Pair', multiplier: 2, color: '#22c55e' },
  one_pair: { label: 'One Pair', multiplier: 0.1, color: '#94a3b8' },
  no_match: { label: 'No Match', multiplier: 0, color: '#f04856' },
};

export const VIDEO_POKER_PAYTABLE: Record<string, { label: string; multiplier: number }> = {
  royal_flush: { label: 'Royal Flush', multiplier: 800 },
  straight_flush: { label: 'Straight Flush', multiplier: 60 },
  four_of_a_kind: { label: 'Four of a Kind', multiplier: 22 },
  full_house: { label: 'Full House', multiplier: 9 },
  flush: { label: 'Flush', multiplier: 6 },
  straight: { label: 'Straight', multiplier: 4 },
  three_of_a_kind: { label: 'Three of a Kind', multiplier: 3 },
  two_pair: { label: 'Two Pair', multiplier: 2 },
  jacks_or_better: { label: 'Jacks or Better', multiplier: 1 },
  none: { label: 'High Card', multiplier: 0 },
};

export const CHICKEN_MULTIPLIERS: Record<RiskLevel, number[]> = {
  low: [1.03, 1.07, 1.12, 1.18, 1.24, 1.32, 1.4, 1.5, 1.61, 1.74, 1.89, 2.07],
  medium: [1.14, 1.33, 1.57, 1.87, 2.26, 2.75, 3.4, 4.25, 5.4, 6.95, 9.1, 12.2],
  high: [1.38, 1.98, 2.91, 4.35, 6.62, 10.3, 16.4, 26.8, 45.2, 78.6, 141, 262],
};

export const DARTS_RINGS = [
  { name: 'Bullseye', min: 0, max: 0.08, multipliers: { low: 8.5, medium: 24, high: 88 } },
  { name: 'Inner Bull', min: 0.08, max: 0.19, multipliers: { low: 3.2, medium: 6.5, high: 16 } },
  { name: 'Triple Ring', min: 0.19, max: 0.34, multipliers: { low: 1.8, medium: 3.1, high: 5.5 } },
  { name: 'Middle Band', min: 0.34, max: 0.56, multipliers: { low: 1.1, medium: 1.4, high: 1.1 } },
  { name: 'Outer Band', min: 0.56, max: 0.78, multipliers: { low: 0.5, medium: 0.2, high: 0 } },
  { name: 'Rim Miss', min: 0.78, max: 1, multipliers: { low: 0, medium: 0, high: 0 } },
] as const;

export const CASES_TIERS: Record<RiskLevel, { name: string; color: string; items: { label: string; rarity: string; mult: number; weight: number; color: string }[] }> = {
  low: {
    name: 'Emerald Case',
    color: '#10d473',
    items: [
      { label: 'Common Chip', rarity: 'Common', mult: 0.2, weight: 40, color: '#64748b' },
      { label: 'Bronze Bar', rarity: 'Common', mult: 0.7, weight: 28, color: '#a16207' },
      { label: 'Silver Token', rarity: 'Uncommon', mult: 1.25, weight: 18, color: '#94a3b8' },
      { label: 'Emerald Shard', rarity: 'Rare', mult: 2.5, weight: 9, color: '#10d473' },
      { label: 'Sapphire Signet', rarity: 'Epic', mult: 8, weight: 4, color: '#38bdf8' },
      { label: 'Ox Crown', rarity: 'Legendary', mult: 35, weight: 1, color: '#f7c948' },
    ],
  },
  medium: {
    name: 'Amethyst Case',
    color: '#a855f7',
    items: [
      { label: 'Dust Coin', rarity: 'Common', mult: 0.1, weight: 48, color: '#64748b' },
      { label: 'Copper Relic', rarity: 'Common', mult: 0.5, weight: 24, color: '#b45309' },
      { label: 'Quartz Prism', rarity: 'Uncommon', mult: 1.6, weight: 15, color: '#94a3b8' },
      { label: 'Amethyst Core', rarity: 'Rare', mult: 4.5, weight: 8, color: '#a855f7' },
      { label: 'Ruby Matrix', rarity: 'Epic', mult: 18, weight: 4, color: '#f04856' },
      { label: 'Golden Titan', rarity: 'Legendary', mult: 120, weight: 1, color: '#f7c948' },
    ],
  },
  high: {
    name: 'Mythic Case',
    color: '#f7c948',
    items: [
      { label: 'Blank Slab', rarity: 'Common', mult: 0, weight: 62, color: '#475569' },
      { label: 'Obsidian Chip', rarity: 'Uncommon', mult: 0.6, weight: 18, color: '#64748b' },
      { label: 'Jade Idol', rarity: 'Rare', mult: 2.5, weight: 11, color: '#10d473' },
      { label: 'Solar Vault', rarity: 'Epic', mult: 12, weight: 6, color: '#f97316' },
      { label: 'Void Diamond', rarity: 'Mythic', mult: 65, weight: 2.4, color: '#c084fc' },
      { label: 'Sovereign Relic', rarity: 'Legendary', mult: 500, weight: 0.6, color: '#f7c948' },
    ],
  },
};

export const TAROT_ARCANA = [
  { name: 'The Fool', numeral: '0', mult: 0.2, color: '#94a3b8' },
  { name: 'The Magician', numeral: 'I', mult: 1.1, color: '#38bdf8' },
  { name: 'High Priestess', numeral: 'II', mult: 1.4, color: '#818cf8' },
  { name: 'The Empress', numeral: 'III', mult: 1.8, color: '#10d473' },
  { name: 'The Emperor', numeral: 'IV', mult: 2.2, color: '#f97316' },
  { name: 'The Lovers', numeral: 'VI', mult: 0.8, color: '#ec4899' },
  { name: 'The Chariot', numeral: 'VII', mult: 2.8, color: '#eab308' },
  { name: 'Wheel of Fortune', numeral: 'X', mult: 5, color: '#f7c948' },
  { name: 'The Tower', numeral: 'XVI', mult: 0, color: '#f04856' },
  { name: 'The Star', numeral: 'XVII', mult: 8, color: '#22d3ee' },
  { name: 'The Sun', numeral: 'XIX', mult: 15, color: '#fbbf24' },
  { name: 'The World', numeral: 'XXI', mult: 25, color: '#a855f7' },
] as const;

export const ROULETTE_WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const ROULETTE_RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export function getRouletteColor(num: number): 'green' | 'red' | 'black' {
  if (num === 0) return 'green';
  return ROULETTE_RED_NUMBERS.has(num) ? 'red' : 'black';
}

export function getBarsMultiplier(barsCount: number, risk: RiskLevel): number {
  const base = risk === 'low' ? 1.15 : risk === 'medium' ? 1.48 : 2.1;
  return Number(Math.pow(base, barsCount).toFixed(2));
}

export const SLOT_THEMES: Record<'tome-of-life' | 'scarab-spin' | 'blue-samurai', {
  title: string;
  accent: string;
  symbols: { id: string; label: string; color: string; weight: number; pay3: number; pay4: number; pay5: number; isWild?: boolean }[];
}> = {
  'tome-of-life': {
    title: 'Tome of Life',
    accent: '#eab308',
    symbols: [
      { id: 'tome', label: 'Tome', color: '#f7c948', weight: 6, pay3: 8, pay4: 35, pay5: 180, isWild: true },
      { id: 'owl', label: 'Owl', color: '#a855f7', weight: 10, pay3: 5, pay4: 18, pay5: 75 },
      { id: 'potion', label: 'Elixir', color: '#10d473', weight: 14, pay3: 3, pay4: 10, pay5: 32 },
      { id: 'feather', label: 'Quill', color: '#38bdf8', weight: 16, pay3: 2, pay4: 6, pay5: 18 },
      { id: 'leaf', label: 'Herb', color: '#4ade80', weight: 20, pay3: 1.2, pay4: 3.5, pay5: 10 },
      { id: 'rune', label: 'Rune', color: '#94a3b8', weight: 24, pay3: 0.8, pay4: 2, pay5: 6 },
    ],
  },
  'scarab-spin': {
    title: 'Scarab Spin',
    accent: '#f59e0b',
    symbols: [
      { id: 'scarab', label: 'Scarab', color: '#fbbf24', weight: 6, pay3: 10, pay4: 40, pay5: 200, isWild: true },
      { id: 'pharaoh', label: 'Pharaoh', color: '#f59e0b', weight: 10, pay3: 5, pay4: 20, pay5: 80 },
      { id: 'ankh', label: 'Ankh', color: '#22d3ee', weight: 14, pay3: 3, pay4: 10, pay5: 30 },
      { id: 'eye', label: 'Horus', color: '#fb923c', weight: 16, pay3: 2, pay4: 6, pay5: 18 },
      { id: 'vase', label: 'Urn', color: '#c084fc', weight: 20, pay3: 1.2, pay4: 3.5, pay5: 10 },
      { id: 'stone', label: 'Glyph', color: '#94a3b8', weight: 24, pay3: 0.8, pay4: 2, pay5: 6 },
    ],
  },
  'blue-samurai': {
    title: 'Blue Samurai',
    accent: '#0ea5e9',
    symbols: [
      { id: 'samurai', label: 'Shogun', color: '#38bdf8', weight: 5, pay3: 12, pay4: 50, pay5: 250, isWild: true },
      { id: 'mask', label: 'Kabuto', color: '#f04856', weight: 10, pay3: 6, pay4: 22, pay5: 90 },
      { id: 'katana', label: 'Katana', color: '#e2e8f0', weight: 14, pay3: 3.2, pay4: 11, pay5: 35 },
      { id: 'fan', label: 'Sensu', color: '#f472b6', weight: 16, pay3: 2, pay4: 6, pay5: 18 },
      { id: 'sakura', label: 'Sakura', color: '#fb7185', weight: 20, pay3: 1.2, pay4: 3.5, pay5: 10 },
      { id: 'coin', label: 'Koban', color: '#fbbf24', weight: 25, pay3: 0.8, pay4: 2, pay5: 6 },
    ],
  },
};

export const SNAKES_BOARD_MULTIPLIERS = [
  1.0, 1.15, 1.35, 1.65, 2.05, 2.6, 3.35, 4.4, 5.9, 8.1, 11.4, 16.5,
];
