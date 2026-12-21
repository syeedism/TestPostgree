/** Shared constants for Hexforge (honeycomb ways slot). Used by the server math and the client stage. */

/** The board is a hexagon of 19 tiles: columns of 3-4-5-4-3. Cells are numbered column by column, top to bottom. */
export const HF_COL_SIZES = [3, 4, 5, 4, 3] as const;
export const HF_COLS = HF_COL_SIZES.length;
export const HF_CELLS = 19;
export const HF_COL_START = [0, 3, 7, 12, 16] as const;
export const HF_WAYS_MAX = 3 * 4 * 5 * 4 * 3;

/** Axial hex coordinates (q = column - 2, r = row within the column offset so the board is a hexagon). */
export const HF_AXIAL: Array<{ q: number; r: number }> = [];
export const HF_CELL_COL: number[] = [];
HF_COL_SIZES.forEach((size, c) => {
  const q = c - 2;
  const rMin = Math.max(-2, -q - 2);
  for (let i = 0; i < size; i++) {
    HF_AXIAL.push({ q, r: rMin + i });
    HF_CELL_COL.push(c);
  }
});

const axialIndex = (q: number, r: number) => HF_AXIAL.findIndex((a) => a.q === q && a.r === r);

const DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;

/** Cells of a ring around the centre, in walking order (each neighbour in the list is next to the one before). */
function ringCells(radius: number): number[] {
  const out: number[] = [];
  let q = -radius;
  let r = radius;
  for (let d = 0; d < 6; d++) {
    for (let s = 0; s < radius; s++) {
      out.push(axialIndex(q, r));
      q += DIRS[d][0];
      r += DIRS[d][1];
    }
  }
  return out;
}

export const HF_CENTER = axialIndex(0, 0);
/** Ring 1 = the 6 tiles around the centre, ring 2 = the 12 tiles on the rim. These are the rotating rings. */
export const HF_RINGS: Record<1 | 2, number[]> = { 1: ringCells(1), 2: ringCells(2) };

/** Symbol ids 0..7 are regular, then the wild and the scatter. */
export const HF_WILD = 8;
export const HF_SCATTER = 9;

export const HF_SYMBOLS = [
  { id: 0, key: 'hourglass', name: 'Hourglass', pays: [0.05, 0.12, 2], weight: 6 },
  { id: 1, key: 'core', name: 'Energy Core', pays: [0.04, 0.08, 1.2], weight: 7 },
  { id: 2, key: 'shardC', name: 'Crimson Shard', pays: [0.03, 0.05, 0.8], weight: 9 },
  { id: 3, key: 'shardD', name: 'Amber Shard', pays: [0.02, 0.04, 0.6], weight: 10 },
  { id: 4, key: 'gear', name: 'Gear', pays: [0.012, 0.02, 0.3], weight: 12 },
  { id: 5, key: 'bolt', name: 'Bolt', pays: [0.01, 0.016, 0.24], weight: 13 },
  { id: 6, key: 'piston', name: 'Piston', pays: [0.008, 0.012, 0.18], weight: 14 },
  { id: 7, key: 'rivet', name: 'Rivet', pays: [0.006, 0.01, 0.14], weight: 15 },
] as const;

/** Free spins by scatter count (3, 4, 5+), and the scatter pay in x of the bet. */
export const HF_FS_SPINS = [8, 12, 16] as const;
export const HF_SCATTER_PAY = [1, 4, 20] as const;
export const HF_MAX_WIN_X = 5000;
/** Calibration applied to every way win (the paytable shows pays x this). */
export const HF_PAY_SCALE = 1.06;
