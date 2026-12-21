import { SLOT_MAP } from './catalog.ts';
import type {
  ArcadeDrumOutcome,
  DrumWinLine,
  HexCascadeStep,
  HexCell,
  HexClusterHit,
  HexCoord,
  HexOutcome,
  MegawaysCell,
  MegawaysOutcome,
  MegawaysReactionStep,
  ReactorCell,
  ReactorModifierEvent,
  ReactorOutcome,
  ReactorStep,
  SymbolDef,
  VaultBaseOutcome,
  VaultOrb,
  VaultRespinState,
} from './types.ts';

let uid = 1;
function nextId(prefix: string): string {
  uid += 1;
  return `${prefix}_${uid}`;
}

function roundMoney(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function pickWeighted<T extends { weight: number }>(items: T[], rng: () => number): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function pickValue(pairs: [number, number][], rng: () => number): number {
  const total = pairs.reduce((s, p) => s + p[1], 0);
  let r = rng() * total;
  for (const [val, w] of pairs) {
    r -= w;
    if (r <= 0) return val;
  }
  return pairs[pairs.length - 1][0];
}

function getSym(slotId: keyof typeof SLOT_MAP, id: string): SymbolDef {
  const slot = SLOT_MAP[slotId];
  return slot.symbols.find((s) => s.id === id) ?? slot.symbols[0];
}

// ═══════════════════════════════════════════════════════════════════
// 1. MEGAWAYS (6 variable reels 2..7 + 4-slot top horizontal tracker)
// ═══════════════════════════════════════════════════════════════════
function randomMegawaysCell(rng: () => number, allowScatter = true, bonusBoost = false): MegawaysCell {
  const slot = SLOT_MAP['iron-megaways'];
  const pool = slot.symbols
    .filter((s) => (allowScatter ? true : s.tier !== 'scatter'))
    .map((s) => ({
      def: s,
      weight: bonusBoost && s.tier === 'wild' ? s.weight * 1.9 : s.weight,
    }));
  const def = pickWeighted(pool, rng).def;
  return { id: nextId(def.id), symbolId: def.id };
}

export function createInitialMegawaysState(rng: () => number = Math.random) {
  const heights = [4, 5, 6, 4, 5, 3];
  const columns = heights.map((h) => Array.from({ length: h }, () => randomMegawaysCell(rng, false)));
  const tracker = Array.from({ length: 4 }, () => randomMegawaysCell(rng, false));
  return { heights, columns, tracker };
}

export function spinMegaways(params: {
  bet: number;
  rng?: () => number;
  isBonus?: boolean;
  startMultiplier?: number;
  forcedHeights?: number[];
  forcedColumns?: MegawaysCell[][];
  forcedTracker?: MegawaysCell[];
}): MegawaysOutcome {
  const rng = params.rng ?? Math.random;
  const bet = params.bet;
  const isBonus = Boolean(params.isBonus);

  const heights =
    params.forcedHeights && params.forcedHeights.length === 6
      ? [...params.forcedHeights]
      : Array.from({ length: 6 }, () => 2 + Math.floor(rng() * 6)); // 2..7 inclusive

  const waysCount = heights.reduce((p, h) => p * h, 1);

  let columns: MegawaysCell[][] = params.forcedColumns
    ? params.forcedColumns.map((col) => col.map((c) => ({ ...c })))
    : heights.map((h) => Array.from({ length: h }, () => randomMegawaysCell(rng, true, isBonus)));

  let tracker: MegawaysCell[] = params.forcedTracker
    ? params.forcedTracker.map((c) => ({ ...c }))
    : Array.from({ length: 4 }, () => randomMegawaysCell(rng, false, isBonus));

  const initialColumns = columns.map((col) => col.map((c) => ({ ...c })));
  const initialTracker = tracker.map((c) => ({ ...c }));

  const reactions: MegawaysReactionStep[] = [];
  let multiplier = params.startMultiplier ?? 1;
  let totalWin = 0;

  for (let step = 0; step < 8; step++) {
    // Evaluate Ways: candidate symbols present on reel 0 (or wild)
    const slot = SLOT_MAP['iron-megaways'];
    const payingSymbols = slot.symbols.filter((s) => s.tier !== 'scatter' && s.tier !== 'wild');

    const winningSymbolIds: string[] = [];
    const mainWinSet = new Set<string>();
    const trackerWinSet = new Set<number>();
    let stepBaseWin = 0;

    for (const sym of payingSymbols) {
      let reelCount = 0;
      let wayProduct = 1;
      const tempMain: string[] = [];
      const tempTracker: number[] = [];

      for (let c = 0; c < 6; c++) {
        let matchesInReel = 0;
        for (let r = 0; r < columns[c].length; r++) {
          const cid = columns[c][r].symbolId;
          if (cid === sym.id || cid === 'iv_wild') {
            matchesInReel++;
            tempMain.push(`${c},${r}`);
          }
        }
        // Top horizontal tracker feeds reels 1, 2, 3, 4
        if (c >= 1 && c <= 4) {
          const tIdx = c - 1;
          const tid = tracker[tIdx].symbolId;
          if (tid === sym.id || tid === 'iv_wild') {
            matchesInReel++;
            tempTracker.push(tIdx);
          }
        }

        if (matchesInReel === 0) break;
        reelCount++;
        wayProduct *= matchesInReel;
      }

      if (reelCount >= 3) {
        const payPerWay = sym.pays[reelCount - 3] ?? 0;
        const winAmt = roundMoney(bet * payPerWay * Math.min(wayProduct, 64) * 0.16);
        if (winAmt > 0) {
          winningSymbolIds.push(sym.id);
          stepBaseWin += winAmt;
          tempMain.forEach((k) => {
            const colNum = Number(k.split(',')[0]);
            if (colNum < reelCount) mainWinSet.add(k);
          });
          tempTracker.forEach((ti) => {
            if (ti + 1 < reelCount) trackerWinSet.add(ti);
          });
        }
      }
    }

    if (mainWinSet.size === 0 && trackerWinSet.size === 0) break;

    const stepWin = roundMoney(stepBaseWin * multiplier);
    totalWin = roundMoney(totalWin + stepWin);

    const columnsBefore = columns.map((col) => col.map((c) => ({ ...c })));
    const trackerBefore = tracker.map((c) => ({ ...c }));

    // Tumble main columns
    const nextCols = columns.map((col, c) => {
      const survivors = col.filter((_, r) => !mainWinSet.has(`${c},${r}`));
      const missing = heights[c] - survivors.length;
      const refills = Array.from({ length: missing }, () => randomMegawaysCell(rng, false, isBonus));
      return [...refills, ...survivors];
    });

    // Slide top horizontal tracker left & refill on the right
    const survivingTracker = tracker.filter((_, i) => !trackerWinSet.has(i));
    const missingT = 4 - survivingTracker.length;
    const refillT = Array.from({ length: missingT }, () => randomMegawaysCell(rng, false, isBonus));
    const nextTracker = [...survivingTracker, ...refillT];

    reactions.push({
      heights: [...heights],
      columnsBefore,
      trackerBefore,
      winningSymbolIds,
      winningMainKeys: Array.from(mainWinSet),
      winningTrackerIndices: Array.from(trackerWinSet),
      multiplier,
      stepWin,
      columnsAfter: nextCols.map((col) => col.map((c) => ({ ...c }))),
      trackerAfter: nextTracker.map((c) => ({ ...c })),
    });

    columns = nextCols;
    tracker = nextTracker;
    multiplier += 1;
  }

  let scatterCount = 0;
  for (const col of columns) {
    for (const c of col) {
      if (c.symbolId === 'iv_scatter') scatterCount++;
    }
  }

  return {
    pattern: 'megaways',
    bet,
    heights,
    waysCount,
    initialColumns,
    initialTracker,
    finalColumns: columns,
    finalTracker: tracker,
    reactions,
    finalMultiplier: multiplier,
    totalWin,
    totalMultiplier: bet > 0 ? roundMoney(totalWin / bet) : 0,
    triggeredBonus: scatterCount >= 3,
    scatterCount,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 2. HEXAGONAL HONEYCOMB (19-cell true axial 3-4-5-4-3 grid)
// ═══════════════════════════════════════════════════════════════════
export const HEX_COLUMN_SIZES = [3, 4, 5, 4, 3];

export const HEX_COORDS: HexCoord[] = (() => {
  const list: HexCoord[] = [];
  let idx = 0;
  for (let col = 0; col < 5; col++) {
    const q = col - 2; // -2, -1, 0, 1, 2
    const rMin = Math.max(-2, -q - 2);
    const rMax = Math.min(2, -q + 2);
    let rowInCol = 0;
    for (let r = rMin; r <= rMax; r++) {
      const s = -q - r;
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
      list.push({ index: idx++, q, r, col, rowInCol, ring });
      rowInCol++;
    }
  }
  return list;
})();

const HEX_COORD_MAP = new Map<string, number>();
HEX_COORDS.forEach((h) => HEX_COORD_MAP.set(`${h.q},${h.r}`, h.index));

export function getHexNeighbors(index: number): number[] {
  const h = HEX_COORDS[index];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ];
  const out: number[] = [];
  for (const [dq, dr] of dirs) {
    const nIdx = HEX_COORD_MAP.get(`${h.q + dq},${h.r + dr}`);
    if (nIdx !== undefined) out.push(nIdx);
  }
  return out;
}

function randomHexCell(rng: () => number, allowScatter = true, isBonus = false): HexCell {
  const slot = SLOT_MAP['solar-hive'];
  const pool = slot.symbols
    .filter((s) => (allowScatter ? true : s.tier !== 'scatter'))
    .map((s) => ({
      def: s,
      weight: isBonus && s.tier === 'wild' ? s.weight * 1.8 : s.weight,
    }));
  const def = pickWeighted(pool, rng).def;
  return { id: nextId(def.id), symbolId: def.id };
}

export function createInitialHexBoard(rng: () => number = Math.random): HexCell[] {
  return Array.from({ length: 19 }, () => randomHexCell(rng, false));
}

export function findHexClusters(board: HexCell[], bet: number): HexClusterHit[] {
  const slot = SLOT_MAP['solar-hive'];
  const targetSymbols = slot.symbols.filter((s) => s.tier !== 'wild' && s.tier !== 'scatter');
  const clusters: HexClusterHit[] = [];
  const used = new Set<string>();

  for (const sym of targetSymbols) {
    const visited = new Set<number>();
    for (let i = 0; i < 19; i++) {
      if (visited.has(i)) continue;
      if (board[i].symbolId !== sym.id) continue;

      const stack = [i];
      const comp: number[] = [];
      visited.add(i);

      while (stack.length > 0) {
        const cur = stack.pop()!;
        comp.push(cur);
        for (const n of getHexNeighbors(cur)) {
          if (visited.has(n)) continue;
          const nSym = board[n].symbolId;
          if (nSym === sym.id || nSym === 'sh_wild') {
            visited.add(n);
            stack.push(n);
          }
        }
      }

      if (comp.length >= 4) {
        const key = [...comp].sort((a, b) => a - b).join(',');
        if (!used.has(key)) {
          used.add(key);
          const tier = comp.length >= 9 ? 3 : comp.length >= 7 ? 2 : comp.length >= 5 ? 1 : 0;
          const payMult = sym.pays[tier] ?? sym.pays[0];
          clusters.push({
            symbolId: sym.id,
            indices: comp,
            count: comp.length,
            stepWin: roundMoney(bet * payMult),
          });
        }
      }
    }
  }

  return clusters;
}

export function spinHexagonal(params: {
  bet: number;
  rng?: () => number;
  isBonus?: boolean;
  forcedBoard?: HexCell[];
}): HexOutcome {
  const rng = params.rng ?? Math.random;
  const bet = params.bet;
  const isBonus = Boolean(params.isBonus);

  let board: HexCell[] = params.forcedBoard
    ? params.forcedBoard.map((c) => ({ ...c }))
    : Array.from({ length: 19 }, () => randomHexCell(rng, true, isBonus));
  const initialBoard = board.map((c) => ({ ...c }));

  const steps: HexCascadeStep[] = [];
  let multiplier = 1;
  let maxMultiplier = 1;
  let totalWin = 0;

  for (let s = 0; s < 8; s++) {
    const clusters = findHexClusters(board, bet);
    if (clusters.length === 0) break;

    const clearedSet = new Set<number>();
    let rawWin = 0;
    for (const cl of clusters) {
      rawWin += cl.stepWin;
      cl.indices.forEach((idx) => clearedSet.add(idx));
    }
    const stepWin = roundMoney(rawWin * multiplier);
    totalWin = roundMoney(totalWin + stepWin);
    maxMultiplier = Math.max(maxMultiplier, multiplier);

    const boardBefore = board.map((c) => ({ ...c }));
    const boardAfter = board.map((c, idx) =>
      clearedSet.has(idx) ? randomHexCell(rng, false, isBonus) : { ...c }
    );

    steps.push({
      boardBefore,
      clusters,
      clearedIndices: Array.from(clearedSet),
      multiplier,
      stepWin,
      boardAfter: boardAfter.map((c) => ({ ...c })),
    });

    board = boardAfter;
    multiplier = Math.min(16, multiplier * 2);
  }

  const scatterCount = board.filter((c) => c.symbolId === 'sh_scatter').length;

  return {
    pattern: 'hexagonal',
    bet,
    initialBoard,
    finalBoard: board,
    steps,
    maxMultiplier,
    totalWin,
    totalMultiplier: bet > 0 ? roundMoney(totalWin / bet) : 0,
    triggeredBonus: !isBonus && scatterCount >= 3,
    scatterCount,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 3. HOLD & WIN VAULT (5×3 Cash Orb Vault + 4 Fixed Jackpots)
// ═══════════════════════════════════════════════════════════════════
export const VAULT_JACKPOTS = [
  { id: 'mini', label: 'MINI', mult: 25, color: '#38bdf8' },
  { id: 'minor', label: 'MINOR', mult: 50, color: '#a3e635' },
  { id: 'major', label: 'MAJOR', mult: 250, color: '#e879f9' },
  { id: 'grand', label: 'GRAND', mult: 1000, color: '#f2b824' },
] as const;

export const VAULT_BASE_ORB_CHANCE = 0.08;
export const VAULT_RESPIN_ORB_CHANCE = 0.12;

const CASH_MULTS: [number, number][] = [
  [1, 40], [2, 28], [3, 16], [5, 9], [8, 4], [10, 2], [15, 0.7], [20, 0.3],
];

export function generateVaultOrb(bet: number, rng: () => number, allowCollector = true): VaultOrb {
  const roll = rng();
  if (roll > 0.997) {
    return { id: nextId('orb_maj'), kind: 'major', betMult: 250, label: 'MAJOR', isNew: true };
  }
  if (roll > 0.99) {
    return { id: nextId('orb_min'), kind: 'minor', betMult: 50, label: 'MINOR', isNew: true };
  }
  if (roll > 0.97) {
    return { id: nextId('orb_mini'), kind: 'mini', betMult: 25, label: 'MINI', isNew: true };
  }
  if (allowCollector && roll > 0.95) {
    return { id: nextId('orb_col'), kind: 'collector', betMult: 0, label: 'COLLECT', isNew: true };
  }
  const m = pickValue(CASH_MULTS, rng);
  return {
    id: nextId('orb_cash'),
    kind: 'cash',
    betMult: m,
    label: `$${roundMoney(bet * m).toFixed(m < 1 ? 2 : 0)}`,
    isNew: true,
  };
}

export function createInitialVaultDisplay(rng: () => number = Math.random): {
  baseSymbols: string[];
  lockedOrbs: (VaultOrb | null)[];
} {
  const slot = SLOT_MAP['vault-breaker'];
  const baseSymbols = Array.from({ length: 15 }, () => pickWeighted(slot.symbols, rng).id);
  const lockedOrbs = Array.from({ length: 15 }, () => null);
  return { baseSymbols, lockedOrbs };
}

export function spinVaultBase(params: {
  bet: number;
  rng?: () => number;
  forcedOrbCount?: number;
}): VaultBaseOutcome {
  const rng = params.rng ?? Math.random;
  const bet = params.bet;
  const slot = SLOT_MAP['vault-breaker'];

  const baseSymbols = Array.from({ length: 15 }, () => pickWeighted(slot.symbols, rng).id);
  const lockedOrbs: (VaultOrb | null)[] = Array(15).fill(null);

  if (typeof params.forcedOrbCount === 'number') {
    const indices = Array.from({ length: 15 }, (_, i) => i);
    for (let k = 0; k < Math.min(params.forcedOrbCount, 12); k++) {
      const pick = Math.floor(rng() * indices.length);
      const cellIdx = indices.splice(pick, 1)[0];
      lockedOrbs[cellIdx] = generateVaultOrb(bet, rng, false);
    }
  } else {
    for (let i = 0; i < 15; i++) {
      if (rng() < VAULT_BASE_ORB_CHANCE) {
        lockedOrbs[i] = generateVaultOrb(bet, rng, false);
      }
    }
  }

  // Evaluate 5 horizontal/diag paylines on non-orb cells
  const lines = [
    [0, 1, 2, 3, 4],
    [5, 6, 7, 8, 9],
    [10, 11, 12, 13, 14],
    [0, 6, 12, 8, 4],
    [10, 6, 2, 8, 14],
  ];
  let lineWin = 0;
  for (const line of lines) {
    if (lockedOrbs[line[0]]) continue;
    const first = baseSymbols[line[0]];
    let count = 1;
    for (let c = 1; c < 5; c++) {
      if (!lockedOrbs[line[c]] && baseSymbols[line[c]] === first) count++;
      else break;
    }
    if (count >= 3) {
      const sym = getSym('vault-breaker', first);
      lineWin += roundMoney(bet * (sym.pays[count - 3] ?? 0));
    }
  }

  const orbCount = lockedOrbs.filter(Boolean).length;
  const triggeredHoldWin = orbCount >= 5;

  return {
    pattern: 'holdnwin',
    bet,
    baseSymbols,
    lockedOrbs,
    orbCount,
    lineWin: roundMoney(lineWin),
    triggeredHoldWin,
    totalWin: roundMoney(lineWin),
    totalMultiplier: bet > 0 ? roundMoney(lineWin / bet) : 0,
  };
}

export function createVaultRespinState(
  initialOrbs: (VaultOrb | null)[],
  bet: number,
  rng: () => number = Math.random
): VaultRespinState {
  const grid: (VaultOrb | null)[] = initialOrbs.map((o) => (o ? { ...o, isNew: false } : null));
  // Ensure at least 5 orbs locked when bought directly
  let count = grid.filter(Boolean).length;
  while (count < 5) {
    const empties = grid.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
    if (empties.length === 0) break;
    const idx = empties[Math.floor(rng() * empties.length)];
    grid[idx] = generateVaultOrb(bet, rng, false);
    count++;
  }
  const totalMult = grid.reduce((s, o) => s + (o ? o.betMult : 0), 0);
  return {
    active: true,
    spinsLeft: 3,
    maxSpins: 3,
    grid,
    totalLockedValue: roundMoney(bet * totalMult),
    lastNewIndices: [],
    collectorIndex: null,
    grandAwarded: false,
  };
}

export function stepVaultRespin(
  state: VaultRespinState,
  bet: number,
  rng: () => number = Math.random
): VaultRespinState {
  const grid: (VaultOrb | null)[] = state.grid.map((o) => (o ? { ...o, isNew: false } : null));
  const newIndices: number[] = [];
  let collectorIndex: number | null = null;

  for (let i = 0; i < 15; i++) {
    if (grid[i]) continue;
    // ~17% chance per empty vault cell so respins feel thrilling & lively
    if (rng() < VAULT_RESPIN_ORB_CHANCE) {
      const orb = generateVaultOrb(bet, rng, collectorIndex === null);
      grid[i] = orb;
      newIndices.push(i);
      if (orb.kind === 'collector') {
        collectorIndex = i;
      }
    }
  }

  // Collector sweeps sum of ALL other locked orbs!
  if (collectorIndex !== null) {
    const sweptMult = grid.reduce(
      (s, o, idx) => (o && idx !== collectorIndex ? s + o.betMult : s),
      0
    );
    const val = Math.max(5, sweptMult);
    grid[collectorIndex] = {
      ...grid[collectorIndex]!,
      betMult: val,
      label: `$${roundMoney(bet * val).toFixed(0)}`,
    };
  }

  const filledCount = grid.filter(Boolean).length;
  const grandAwarded = filledCount === 15;
  const spinsLeft = grandAwarded
    ? 0
    : newIndices.length > 0
      ? state.maxSpins
      : Math.max(0, state.spinsLeft - 1);

  const lockedMultSum = grid.reduce((s, o) => s + (o ? o.betMult : 0), 0);
  const grandBonusMult = grandAwarded ? 1000 : 0;

  return {
    active: spinsLeft > 0,
    spinsLeft,
    maxSpins: state.maxSpins,
    grid,
    totalLockedValue: roundMoney(bet * (lockedMultSum + grandBonusMult)),
    lastNewIndices: newIndices,
    collectorIndex,
    grandAwarded,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 4. 7×7 REACTOR MEGA-CLUSTER + 4-STAGE CHARGE METER
// ═══════════════════════════════════════════════════════════════════
function randomReactorCell(rng: () => number, allowWild = true): ReactorCell {
  const slot = SLOT_MAP['forge-reactor'];
  const pool = slot.symbols.filter((s) => (allowWild ? true : s.tier !== 'wild'));
  const def = pickWeighted(pool, rng);
  return { id: nextId(def.id), symbolId: def.id };
}

export function createInitialReactorGrid(rng: () => number = Math.random): ReactorCell[][] {
  return Array.from({ length: 7 }, () => Array.from({ length: 7 }, () => randomReactorCell(rng, false)));
}

function findReactorClusters(grid: ReactorCell[][]): { symbolId: string; keys: string[]; count: number }[] {
  const visited = Array.from({ length: 7 }, () => Array(7).fill(false));
  const out: { symbolId: string; keys: string[]; count: number }[] = [];
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 7; r++) {
      if (visited[c][r]) continue;
      const sym = grid[c][r].symbolId;
      if (sym === 'fs_hammer') {
        visited[c][r] = true;
        continue;
      }
      const stack: [number, number][] = [[c, r]];
      const comp: [number, number][] = [];
      visited[c][r] = true;
      while (stack.length > 0) {
        const [cc, rr] = stack.pop()!;
        comp.push([cc, rr]);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = cc + dc;
          const nr = rr + dr;
          if (nc >= 0 && nc < 7 && nr >= 0 && nr < 7 && !visited[nc][nr]) {
            const ns = grid[nc][nr].symbolId;
            if (ns === sym || ns === 'fs_hammer') {
              visited[nc][nr] = true;
              stack.push([nc, nr]);
            }
          }
        }
      }
      if (comp.length >= 5) {
        out.push({
          symbolId: sym,
          keys: comp.map(([cc, rr]) => `${cc},${rr}`),
          count: comp.length,
        });
      }
    }
  }
  return out;
}

/** Charge needed for NOVA / CROSS / WILDS / MEGA. */
export const REACTOR_REQ = [14, 32, 52, 76] as const;
export const REACTOR_MOD_WIN = [0.2, 0.3, 0.25, 0.8] as const;

export function spinReactor7x7(params: {
  bet: number;
  rng?: () => number;
  isBonus?: boolean;
  forcedGrid?: ReactorCell[][];
}): ReactorOutcome {
  const rng = params.rng ?? Math.random;
  const bet = params.bet;
  const isBonus = Boolean(params.isBonus);

  let grid: ReactorCell[][] = params.forcedGrid
    ? params.forcedGrid.map((col) => col.map((cell) => ({ ...cell })))
    : Array.from({ length: 7 }, () => Array.from({ length: 7 }, () => randomReactorCell(rng, true)));

  const initialGrid = grid.map((col) => col.map((cell) => ({ ...cell })));
  const steps: ReactorStep[] = [];
  let charge = isBonus ? 8 : 0;
  let stagesTriggered = 0;
  let totalWin = 0;

  const THRESHOLDS = [
    { level: 1, req: REACTOR_REQ[0], name: 'Nova Blast' },
    { level: 2, req: REACTOR_REQ[1], name: 'Cross Zap' },
    { level: 3, req: REACTOR_REQ[2], name: 'Wild Drop' },
    { level: 4, req: REACTOR_REQ[3], name: 'Mega 2×2 Core' },
  ];

  for (let s = 0; s < 10; s++) {
    const clusters = findReactorClusters(grid);
    let modifier: ReactorModifierEvent | null = null;
    const clearedSet = new Set<string>();
    let stepWin = 0;

    if (clusters.length > 0) {
      for (const cl of clusters) {
        const sym = getSym('forge-reactor', cl.symbolId);
        const tier = cl.count >= 12 ? 3 : cl.count >= 9 ? 2 : cl.count >= 7 ? 1 : 0;
        stepWin += roundMoney(bet * (sym.pays[tier] ?? sym.pays[0]));
        cl.keys.forEach((k) => clearedSet.add(k));
      }
    } else if (stagesTriggered < THRESHOLDS.length && charge >= THRESHOLDS[stagesTriggered].req) {
      const th = THRESHOLDS[stagesTriggered];
      stagesTriggered = th.level;
      const affected: string[] = [];

      if (th.level === 1) {
        // Nova Blast: clear 3x3 center
        for (let c = 2; c <= 4; c++) {
          for (let r = 2; r <= 4; r++) {
            clearedSet.add(`${c},${r}`);
            affected.push(`${c},${r}`);
          }
        }
        stepWin = roundMoney(bet * REACTOR_MOD_WIN[0]);
      } else if (th.level === 2) {
        // Cross Zap: clear center row & center col
        for (let i = 0; i < 7; i++) {
          clearedSet.add(`${i},3`);
          clearedSet.add(`3,${i}`);
          affected.push(`${i},3`, `3,${i}`);
        }
        stepWin = roundMoney(bet * REACTOR_MOD_WIN[1]);
      } else if (th.level === 3) {
        // Wild Drop: place 4 wilds
        for (let w = 0; w < 4; w++) {
          const c = Math.floor(rng() * 7);
          const r = Math.floor(rng() * 7);
          grid[c][r] = { id: nextId('wild_drop'), symbolId: 'fs_hammer' };
          affected.push(`${c},${r}`);
        }
        stepWin = roundMoney(bet * REACTOR_MOD_WIN[2]);
      } else {
        // Mega 2×2 Core
        const mc = 2 + Math.floor(rng() * 3);
        const mr = 2 + Math.floor(rng() * 3);
        for (let dc = 0; dc <= 1; dc++) {
          for (let dr = 0; dr <= 1; dr++) {
            grid[mc + dc][mr + dr] = { id: nextId('mega'), symbolId: 'fs_hammer', isMega: true };
            affected.push(`${mc + dc},${mr + dr}`);
          }
        }
        stepWin = roundMoney(bet * REACTOR_MOD_WIN[3]);
      }
      modifier = { stage: th.level, name: th.name, affectedKeys: affected };
    } else {
      break;
    }

    const chargeBefore = charge;
    charge = Math.min(REACTOR_REQ[3] + 8, charge + clearedSet.size);
    totalWin = roundMoney(totalWin + stepWin);

    const gridBefore = grid.map((col) => col.map((cell) => ({ ...cell })));
    const nextGrid: ReactorCell[][] = [];
    for (let c = 0; c < 7; c++) {
      const survivors = grid[c].filter((_, r) => !clearedSet.has(`${c},${r}`));
      const missing = 7 - survivors.length;
      const spawned = Array.from({ length: missing }, () => randomReactorCell(rng, true));
      nextGrid.push([...spawned, ...survivors]);
    }

    steps.push({
      gridBefore,
      clusters,
      clearedKeys: Array.from(clearedSet),
      chargeBefore,
      chargeAfter: charge,
      modifier,
      stepWin,
      gridAfter: nextGrid.map((col) => col.map((cell) => ({ ...cell }))),
    });

    grid = nextGrid;
  }

  return {
    pattern: 'reactor',
    bet,
    initialGrid,
    finalGrid: grid,
    steps,
    finalCharge: charge,
    stagesTriggered,
    totalWin,
    totalMultiplier: bet > 0 ? roundMoney(totalWin / bet) : 0,
    triggeredBonus: !isBonus && stagesTriggered >= 4,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 5. 3×3 ARCADE STEPPER + 4TH MULTIPLIER DRUM (×1..×100)
// ═══════════════════════════════════════════════════════════════════
export const DRUM_MULTIPLIERS: number[] = [1, 2, 3, 5, 10, 25, 50, 100];

const DRUM_WEIGHTS: [number, number][] = [
  [1, 30], [2, 26], [3, 18], [5, 13], [10, 7], [25, 3.5], [50, 1.8], [100, 0.7],
];

const ARCADE_LINES: { label: string; coords: [number, number][] }[] = [
  { label: 'Mid', coords: [[0, 1], [1, 1], [2, 1]] },
  { label: 'Top', coords: [[0, 0], [1, 0], [2, 0]] },
  { label: 'Bot', coords: [[0, 2], [1, 2], [2, 2]] },
  { label: 'Diag ↘', coords: [[0, 0], [1, 1], [2, 2]] },
  { label: 'Diag ↗', coords: [[0, 2], [1, 1], [2, 0]] },
];

export function createInitialArcadeGrid(rng: () => number = Math.random): string[][] {
  const slot = SLOT_MAP['neon-drum'];
  return Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => pickWeighted(slot.symbols, rng).id));
}

export function spinArcadeDrum(params: {
  bet: number;
  rng?: () => number;
  isBonus?: boolean;
  forcedGrid?: string[][];
  forcedMultiplier?: number;
}): ArcadeDrumOutcome {
  const rng = params.rng ?? Math.random;
  const bet = params.bet;
  const isBonus = Boolean(params.isBonus);
  const slot = SLOT_MAP['neon-drum'];

  const grid: string[][] = params.forcedGrid
    ? params.forcedGrid.map((col) => [...col])
    : Array.from({ length: 3 }, () =>
        Array.from({ length: 3 }, () => pickWeighted(slot.symbols, rng).id)
      );

  let drumMultiplier =
    typeof params.forcedMultiplier === 'number'
      ? params.forcedMultiplier
      : pickValue(
          isBonus
            ? [[2, 20], [3, 22], [5, 22], [10, 18], [25, 10], [50, 5], [100, 3]]
            : DRUM_WEIGHTS,
          rng
        );

  // Evaluate 5 classic 3x3 lines
  const winLines: DrumWinLine[] = [];
  for (let li = 0; li < ARCADE_LINES.length; li++) {
    const line = ARCADE_LINES[li];
    const syms = line.coords.map(([c, r]) => grid[c][r]);
    const nonWild = syms.find((s) => s !== 'nc_wild') ?? 'nc_wild';
    const allMatch = syms.every((s) => s === nonWild || s === 'nc_wild');
    if (allMatch) {
      const def = getSym('neon-drum', nonWild);
      const basePay = def.pays[0] ?? 0;
      const totalPay = roundMoney(bet * basePay * drumMultiplier);
      winLines.push({
        lineIndex: li,
        label: line.label,
        symbolId: nonWild,
        coords: line.coords,
        basePay,
        drumMultiplier,
        totalPay,
      });
    }
  }

  // Hyper Nudge flair: if winning line hit ×1, 35% chance to nudge up!
  let nudged = false;
  if (winLines.length > 0 && drumMultiplier === 1 && rng() < 0.35 && !params.forcedMultiplier) {
    nudged = true;
    drumMultiplier = pickValue([[2, 45], [3, 30], [5, 20], [10, 5]], rng);
    for (const wl of winLines) {
      wl.drumMultiplier = drumMultiplier;
      wl.totalPay = roundMoney(bet * wl.basePay * drumMultiplier);
    }
  }

  const totalWin = roundMoney(winLines.reduce((s, l) => s + l.totalPay, 0));

  return {
    pattern: 'drum',
    bet,
    grid,
    drumMultiplier,
    nudged,
    winLines,
    totalWin,
    totalMultiplier: bet > 0 ? roundMoney(totalWin / bet) : 0,
    triggeredBonus: !isBonus && drumMultiplier >= 50 && winLines.length > 0,
  };
}
