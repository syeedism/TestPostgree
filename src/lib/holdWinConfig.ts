/** Shared constants for the Hold & Win slot (used by the server math and the client stage). */
export const HW_COLS = 5;
export const HW_ROWS = 3;
export const HW_CELLS = HW_COLS * HW_ROWS;

/** Cell codes: 0..4 symbols, HW_WILD, or HW_COIN_BASE + value (cash coin) / HW_JP_BASE + tier (jackpot coin). */
export const HW_WILD = 5;
export const HW_COIN_BASE = 100;
export const HW_JP_BASE = 900;

export const HW_SYMBOLS = [
  { id: 0, key: 'crown', name: 'Crown', pays: [12, 60, 250], weight: 4 },
  { id: 1, key: 'goblet', name: 'Goblet', pays: [8, 30, 120], weight: 6 },
  { id: 2, key: 'ring', name: 'Ring', pays: [5, 20, 75], weight: 8 },
  { id: 3, key: 'ruby', name: 'Ruby', pays: [3, 12, 50], weight: 10 },
  { id: 4, key: 'pearl', name: 'Pearl', pays: [1.5, 7, 30], weight: 12 },
] as const;

/** Jackpot coins, as multiples of the total bet. The GRAND is won by filling all 15 cells. */
export const HW_JACKPOTS = [
  { tier: 1, name: 'MINI', x: 20 },
  { tier: 2, name: 'MINOR', x: 50 },
  { tier: 3, name: 'MAJOR', x: 250 },
] as const;
export const HW_GRAND_X = 1000;

export const HW_PAYLINES: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [0, 1, 1, 1, 0],
];

export const HW_TRIGGER_COINS = 6;
export const HW_START_RESPINS = 3;
export const HW_MAX_WIN_X = 3000;
