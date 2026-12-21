export type PatternSlotId =
  | 'iron-megaways'
  | 'solar-hive'
  | 'vault-breaker'
  | 'forge-reactor'
  | 'neon-drum';

export type GameId = PatternSlotId | 'golden-keno' | 'snakes-ladders' | 'ludo-arena';
export type SlotId = GameId;

export type SymbolTier = 'low' | 'mid' | 'high' | 'wild' | 'special' | 'scatter';

export interface SymbolDef {
  id: string;
  label: string;
  tier: SymbolTier;
  pays: number[];
  weight: number;
  color: string;
}

export interface SlotThemeConfig {
  bgPrimary: string;
  bgSecondary: string;
  frameBg: string;
  frameBorder: string;
  cellBg: string;
  cellAltBg: string;
  accent: string;
  accentSecondary: string;
  accentText: string;
  glowRgba: string;
}

export interface SlotDefinition {
  id: PatternSlotId;
  title: string;
  subtitle: string;
  patternTag: 'megaways' | 'hexagonal' | 'holdnwin' | 'reactor' | 'drum';
  mechanicName: string;
  mechanicSummary: string;
  gridLabel: string;
  filterGroup: 'ways' | 'cluster' | 'holdnwin';
  volatility: number;
  rtp: string;
  maxWinLabel: string;
  bonusName: string;
  bonusBuyMultiplier: number;
  bonusSpins: number;
  accent: string;
  accentSecondary: string;
  theme: SlotThemeConfig;
  symbols: SymbolDef[];
  features: { title: string; detail: string }[];
}

export interface SpinHistoryEntry {
  id: string;
  slotId: GameId;
  slotTitle: string;
  bet: number;
  win: number;
  multiplier: number;
  timestamp: number;
  isBonus: boolean;
}

// ─── 1. MEGAWAYS TYPES ─────────────────────────────────────────────
export interface MegawaysCell {
  id: string;
  symbolId: string;
}

export interface MegawaysReactionStep {
  heights: number[];
  columnsBefore: MegawaysCell[][]; // 6 columns, variable length 2..7
  trackerBefore: MegawaysCell[]; // 4 symbols above reels 1..4
  winningSymbolIds: string[];
  winningMainKeys: string[]; // "col,row"
  winningTrackerIndices: number[]; // 0..3
  multiplier: number;
  stepWin: number;
  columnsAfter: MegawaysCell[][];
  trackerAfter: MegawaysCell[];
}

export interface MegawaysOutcome {
  pattern: 'megaways';
  bet: number;
  heights: number[]; // length 6, each 2..7
  waysCount: number; // product of heights
  initialColumns: MegawaysCell[][];
  initialTracker: MegawaysCell[];
  finalColumns: MegawaysCell[][];
  finalTracker: MegawaysCell[];
  reactions: MegawaysReactionStep[];
  finalMultiplier: number;
  totalWin: number;
  totalMultiplier: number;
  triggeredBonus: boolean;
  scatterCount: number;
}

// ─── 2. HEXAGONAL HONEYCOMB TYPES ─────────────────────────────────
export interface HexCoord {
  index: number;
  q: number; // axial col -2..2
  r: number; // axial row
  col: number; // visual column 0..4 (sizes 3,4,5,4,3)
  rowInCol: number;
  ring: number; // 0 = center, 1 = inner ring, 2 = outer ring
}

export interface HexCell {
  id: string;
  symbolId: string;
}

export interface HexClusterHit {
  symbolId: string;
  indices: number[];
  count: number;
  stepWin: number;
}

export interface HexCascadeStep {
  boardBefore: HexCell[];
  clusters: HexClusterHit[];
  clearedIndices: number[];
  multiplier: number;
  stepWin: number;
  boardAfter: HexCell[];
}

export interface HexOutcome {
  pattern: 'hexagonal';
  bet: number;
  initialBoard: HexCell[];
  finalBoard: HexCell[];
  steps: HexCascadeStep[];
  maxMultiplier: number;
  totalWin: number;
  totalMultiplier: number;
  triggeredBonus: boolean;
  scatterCount: number;
}

// ─── 3. HOLD & WIN VAULT TYPES ────────────────────────────────────
export type VaultOrbKind = 'cash' | 'mini' | 'minor' | 'major' | 'grand' | 'collector';

export interface VaultOrb {
  id: string;
  kind: VaultOrbKind;
  betMult: number; // e.g. 2, 5, 25, 50, 250, 1000
  label: string;
  isNew?: boolean;
}

export interface VaultRespinState {
  active: boolean;
  spinsLeft: number;
  maxSpins: number;
  grid: (VaultOrb | null)[]; // flat 15 cells (5 cols × 3 rows)
  totalLockedValue: number; // dollar amount
  lastNewIndices: number[];
  collectorIndex: number | null;
  grandAwarded: boolean;
}

export interface VaultBaseOutcome {
  pattern: 'holdnwin';
  bet: number;
  baseSymbols: string[]; // 15 display symbols for non-orb cells
  lockedOrbs: (VaultOrb | null)[]; // 15 cells
  orbCount: number;
  lineWin: number;
  triggeredHoldWin: boolean;
  totalWin: number;
  totalMultiplier: number;
}

// ─── 4. 7×7 REACTOR MEGA-CLUSTER TYPES ────────────────────────────
export interface ReactorCell {
  id: string;
  symbolId: string;
  isMega?: boolean;
}

export interface ReactorModifierEvent {
  stage: number; // 1=NOVA BLAST, 2=CROSS ZAP, 3=WILD DROP, 4=MEGA 2x2
  name: string;
  affectedKeys: string[];
}

export interface ReactorStep {
  gridBefore: ReactorCell[][]; // 7×7
  clusters: { symbolId: string; keys: string[]; count: number }[];
  clearedKeys: string[];
  chargeBefore: number;
  chargeAfter: number;
  modifier: ReactorModifierEvent | null;
  stepWin: number;
  gridAfter: ReactorCell[][];
}

export interface ReactorOutcome {
  pattern: 'reactor';
  bet: number;
  initialGrid: ReactorCell[][];
  finalGrid: ReactorCell[][];
  steps: ReactorStep[];
  finalCharge: number;
  stagesTriggered: number;
  totalWin: number;
  totalMultiplier: number;
  triggeredBonus: boolean;
}

// ─── 5. 3×3 ARCADE DRUM + MULTIPLIER WHEEL TYPES ─────────────────
export interface DrumWinLine {
  lineIndex: number;
  label: string;
  symbolId: string;
  coords: [number, number][]; // [col,row]
  basePay: number;
  drumMultiplier: number;
  totalPay: number;
}

export interface ArcadeDrumOutcome {
  pattern: 'drum';
  bet: number;
  grid: string[][]; // 3×3 symbol IDs
  drumMultiplier: number; // 4th vertical reel value (1,2,3,5,10,25,50,100)
  nudged: boolean;
  winLines: DrumWinLine[];
  totalWin: number;
  totalMultiplier: number;
  triggeredBonus: boolean;
}

export type AnyPatternOutcome =
  | MegawaysOutcome
  | HexOutcome
  | VaultBaseOutcome
  | ReactorOutcome
  | ArcadeDrumOutcome;
