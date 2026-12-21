/** Gilded Hourglass (HourDrop Studio slot): constants shared by the server engine and the play screen. */

export const COLS = 6;
export const ROWS = 5;
export const CELLS = COLS * ROWS;
export const MIN_CLUSTER = 8;
export const MAX_WIN_X = 5000;

export const SCATTER = 8;
/** Orb cells are encoded in grids as ORB_BASE + multiplier value. */
export const ORB_BASE = 100;

export interface SlotSymbol {
  id: number;
  key: string;
  name: string;
  /** Pay multipliers of the bet for 8-9, 10-11 and 12+ symbols. */
  pay: [number, number, number];
  weight: number;
}

/** Index = symbol id. 0 is the top prize symbol. Tuned by simulation (see server/slotEngine.test.ts). */
export const SYMBOLS: SlotSymbol[] = [
  { id: 0, key: 'crown', name: 'Crown', pay: [7, 18, 36], weight: 5 },
  { id: 1, key: 'goblet', name: 'Goblet', pay: [2, 7.5, 18], weight: 6 },
  { id: 2, key: 'ring', name: 'Ring', pay: [1.5, 4, 11], weight: 6 },
  { id: 3, key: 'ruby', name: 'Ruby', pay: [1.1, 1.5, 9], weight: 7 },
  { id: 4, key: 'topaz', name: 'Topaz', pay: [0.75, 1.1, 7], weight: 7 },
  { id: 5, key: 'emerald', name: 'Emerald', pay: [0.6, 0.9, 6], weight: 7 },
  { id: 6, key: 'sapphire', name: 'Sapphire', pay: [0.4, 0.75, 3.5], weight: 8 },
  { id: 7, key: 'pearl', name: 'Pearl', pay: [0.3, 0.65, 3], weight: 8 },
];

