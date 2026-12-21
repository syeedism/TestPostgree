export type GameCategory =
  | 'Instant'
  | 'Grid & Board'
  | 'Table & Cards'
  | 'Crash & Curve'
  | 'Arcade'
  | 'Studio';

export type Volatility = 'Low' | 'Medium' | 'High' | 'Extreme';

export type PlayableGameId =
  | 'dice'
  | 'mines'
  | 'plinko'
  | 'limbo'
  | 'crash'
  | 'wheel'
  | 'keno'
  | 'hilo'
  | 'blackjack'
  | 'baccarat'
  | 'dragon-tower'
  | 'chicken'
  | 'packs'
  | 'flappy'
  | 'lines'
  | 'blitz'
  | 'snakes'
  | 'slide'
  | 'flip'
  | 'slice'
  | 'marble-race'
  | 'moles'
  | 'cash-hunt'
  | 'pump'
  | 'russian-roulette'
  | 'darts'
  | 'dragon-slayer'
  | 'rock-paper-scissors'
  | 'trenball'
  | 'dragon-tiger'
  | 'studio-slot'
  | 'hourglass-vault'
  | 'hexforge';

export interface GameControlField {
  key: string;
  label: string;
  type: 'number' | 'select' | 'toggle' | 'slider';
  defaultValue: string | number | boolean;
  options?: string[];
  min?: number;
  max?: number;
}

export interface OriginalGameSpec {
  id: string;
  name: string;
  category: GameCategory;
  rtp: number;
  houseEdge: number;
  maxMultiplier: number;
  minBet: number;
  maxBet: number;
  volatility: Volatility;
  playable: boolean;
  description: string;
  payoutFormula: string;
  fairnessAlgo: string;
  controls: GameControlField[];
}

export const ORIGINALS_CATALOG: OriginalGameSpec[] = [
  {
    id: 'studio-slot',
    name: 'Gilded Hourglass',
    category: 'Studio',
    rtp: 94.0,
    houseEdge: 6.0,
    maxMultiplier: 5000,
    minBet: 0.1,
    maxBet: 1000,
    volatility: 'High',
    playable: true,
    description: 'HourDrop Studio flagship: 6x5 scatter-pays slot with tumbling wins, gold multiplier orbs and free spins.',
    payoutFormula: '8+ matching symbols pay anywhere; wins tumble; orb multipliers; payout scaled to (1 - edge)',
    fairnessAlgo: 'HMAC-SHA256 stream seeded by serverSeed, clientSeed:nonce:0 drives every cell and orb',
    controls: [{ key: 'turbo', label: 'Animation speed', type: 'select', defaultValue: 'normal', options: ['normal', 'turbo'] }],
  },
  {
    id: 'hourglass-vault',
    name: 'Hourglass Vault',
    category: 'Studio',
    rtp: 94.0,
    houseEdge: 6.0,
    maxMultiplier: 3000,
    minBet: 0.1,
    maxBet: 1000,
    volatility: 'High',
    playable: true,
    description: 'HourDrop Studio Hold & Win slot: 5x3 reels, 10 lines, gold coins, 3 respins, MINI / MINOR / MAJOR / GRAND jackpots.',
    payoutFormula: '10 paylines 3-5 of a kind; 6+ coins start Hold & Win; coin values and jackpots add up; payout scaled to (1 - edge)',
    fairnessAlgo: 'HMAC-SHA256 stream seeded by serverSeed, clientSeed:nonce:0 drives every cell, coin and respin',
    controls: [{ key: 'turbo', label: 'Animation speed', type: 'select', defaultValue: 'normal', options: ['normal', 'turbo'] }],
  },
  {
    id: 'hexforge',
    name: 'Hexforge',
    category: 'Studio',
    rtp: 94.0,
    houseEdge: 6.0,
    maxMultiplier: 5000,
    minBet: 0.1,
    maxBet: 1000,
    volatility: 'High',
    playable: true,
    description: 'HourDrop Studio honeycomb slot: 19 hex tiles, 720 ways to win, Forge rings that rotate for re-wins, and free spins with a growing multiplier.',
    payoutFormula: '720 ways, 3-5 matching columns from the left; the Forge rotates the inner or outer ring to its best alignment and re-pays at a growing multiplier; 3+ turbines start free spins; payout scaled to (1 - edge)',
    fairnessAlgo: 'HMAC-SHA256 stream seeded by serverSeed, clientSeed:nonce:0 drives every tile, rotation and free spin',
    controls: [{ key: 'turbo', label: 'Animation speed', type: 'select', defaultValue: 'normal', options: ['normal', 'turbo'] }],
  },
  {
    id: 'dice',
    name: 'Dice',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 9900,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Low',
    playable: true,
    description: 'Predict whether a 0.00–100.00 roll lands over or under your chosen threshold.',
    payoutFormula: '(100 - houseEdge) / winChance',
    fairnessAlgo: 'HMAC-SHA256(serverSeed, clientSeed:nonce:0) -> [0, 10000) / 100',
    controls: [
      { key: 'mode', label: 'Roll Direction', type: 'select', defaultValue: 'over', options: ['over', 'under'] },
      { key: 'target', label: 'Target Number', type: 'slider', defaultValue: 50.5, min: 2, max: 98 },
    ],
  },
  {
    id: 'mines',
    name: 'Mines',
    category: 'Grid & Board',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 5148297,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'High',
    playable: true,
    description: 'Uncover safe gems across a 5x5 grid while avoiding hidden mines; cash out anytime.',
    payoutFormula: '(1 - houseEdge/100) * C(25, picks) / C(25 - mines, picks)',
    fairnessAlgo: 'Fisher-Yates shuffle seeded by HMAC-SHA256(serverSeed, clientSeed:nonce)',
    controls: [
      { key: 'minesCount', label: 'Mines Count', type: 'slider', defaultValue: 3, min: 1, max: 24 },
      { key: 'gridSize', label: 'Grid Size', type: 'select', defaultValue: '5x5', options: ['5x5'] },
    ],
  },
  {
    id: 'plinko',
    name: 'Plinko',
    category: 'Grid & Board',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Drop spheres down a pegged pyramid into risk-weighted multiplier pockets.',
    payoutFormula: 'Binomial pocket odds scaled to (1 - houseEdge/100) EV',
    fairnessAlgo: 'Sequence of binary left/right HMAC-SHA256 bits over N rows',
    controls: [
      { key: 'risk', label: 'Risk Tier', type: 'select', defaultValue: 'medium', options: ['low', 'medium', 'high'] },
      { key: 'rows', label: 'Pin Rows', type: 'select', defaultValue: '12', options: ['8', '12', '16'] },
    ],
  },
  {
    id: 'crash',
    name: 'Crash',
    category: 'Crash & Curve',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1000000,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Extreme',
    playable: true,
    description: 'Ride an ascending exponential multiplier curve and cash out before it drops.',
    payoutFormula: 'max(1.00, floor((1 - edge) / (1 - U) * 100) / 100)',
    fairnessAlgo: 'HMAC-SHA256 hash-chain mapped to inverse CDF crash point',
    controls: [
      { key: 'autoCashout', label: 'Auto Cashout', type: 'number', defaultValue: 2.0, min: 1.01, max: 10000 },
    ],
  },
  {
    id: 'limbo',
    name: 'Limbo',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1000000,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Extreme',
    playable: true,
    description: 'Set a target multiplier and roll instantly to match or beat your chosen threshold.',
    payoutFormula: 'result >= target ? target : 0; winChance = (100 - edge) / target',
    fairnessAlgo: 'HMAC-SHA256 float mapped to heavy-tailed multiplier distribution',
    controls: [
      { key: 'targetMultiplier', label: 'Target Multiplier', type: 'number', defaultValue: 2.0, min: 1.01, max: 1000000 },
    ],
  },
  {
    id: 'wheel',
    name: 'Wheel',
    category: 'Arcade',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 49.5,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Spin a segmented multiplier wheel tuned by risk level and segment count.',
    payoutFormula: 'Segment payout proportional to 1 / probability * (1 - edge)',
    fairnessAlgo: 'HMAC-SHA256 uniform index across segment count',
    controls: [
      { key: 'risk', label: 'Risk Tier', type: 'select', defaultValue: 'medium', options: ['low', 'medium', 'high'] },
      { key: 'segments', label: 'Segments', type: 'select', defaultValue: '20', options: ['10', '20', '30'] },
    ],
  },
  {
    id: 'keno',
    name: 'Keno',
    category: 'Grid & Board',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Pick 1 to 10 spots on a 40-tile board; 10 winning numbers are drawn per round.',
    payoutFormula: 'Hypergeometric match table calibrated to 99% RTP',
    fairnessAlgo: 'Fisher-Yates draw of 10 unique numbers from 1..40',
    controls: [
      { key: 'risk', label: 'Risk Tier', type: 'select', defaultValue: 'classic', options: ['classic', 'low', 'medium', 'high'] },
      { key: 'picks', label: 'Selected Spots', type: 'slider', defaultValue: 5, min: 1, max: 10 },
    ],
  },
  {
    id: 'hilo',
    name: 'Hilo',
    category: 'Table & Cards',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 100000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Predict whether the next card drawn ranks higher or lower to compound your streak.',
    payoutFormula: 'Product of (1 - edge) / P(next card matches call)',
    fairnessAlgo: 'HMAC-SHA256 infinite-deck card cursor stream',
    controls: [
      { key: 'choice', label: 'Prediction', type: 'select', defaultValue: 'higher', options: ['higher', 'lower', 'skip'] },
    ],
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    category: 'Table & Cards',
    rtp: 99.4,
    houseEdge: 0.6,
    maxMultiplier: 2.5,
    minBet: 0.5,
    maxBet: 10000,
    volatility: 'Low',
    playable: true,
    description: 'Classic 21 card table with 3:2 natural blackjack, split, double, and insurance.',
    payoutFormula: 'Standard win 2.0x; Blackjack 2.5x; Push 1.0x',
    fairnessAlgo: 'Infinite/multi-deck HMAC-SHA256 cursor stream',
    controls: [
      { key: 'action', label: 'Table Action', type: 'select', defaultValue: 'hit', options: ['hit', 'stand', 'double', 'split'] },
    ],
  },
  {
    id: 'baccarat',
    name: 'Baccarat',
    category: 'Table & Cards',
    rtp: 98.94,
    houseEdge: 1.06,
    maxMultiplier: 9.0,
    minBet: 0.5,
    maxBet: 10000,
    volatility: 'Low',
    playable: true,
    description: 'Back Player, Banker, or Tie hands following standard third-card drawing rules.',
    payoutFormula: 'Player 2.0x; Banker 1.95x; Tie 9.0x',
    fairnessAlgo: 'HMAC-SHA256 6-card deal stream',
    controls: [
      { key: 'side', label: 'Hand Selection', type: 'select', defaultValue: 'banker', options: ['player', 'banker', 'tie'] },
    ],
  },
  {
    id: 'dragon-tower',
    name: 'Dragon Tower',
    category: 'Grid & Board',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 10240,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Climb multi-row tower levels choosing safe tiles according to selected difficulty.',
    payoutFormula: '(1 - edge) * (cols / safePerRow)^levels',
    fairnessAlgo: 'HMAC-SHA256 per-level trap placement array',
    controls: [
      { key: 'difficulty', label: 'Difficulty', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard', 'expert', 'master'] },
    ],
  },
  {
    id: 'chicken',
    name: 'Chicken',
    category: 'Arcade',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 10000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Advance lane-by-lane across hazards with escalating step multipliers.',
    payoutFormula: 'Cumulative safe-lane odds adjusted by house edge',
    fairnessAlgo: 'HMAC-SHA256 lane collision outcome per step',
    controls: [
      { key: 'difficulty', label: 'Traffic Risk', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard'] },
    ],
  },
  {
    id: 'packs',
    name: 'Packs',
    category: 'Arcade',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1000,
    minBet: 0.5,
    maxBet: 2500,
    volatility: 'High',
    playable: true,
    description: 'Open tiered mystery packs revealing rarity-weighted multiplier cards.',
    payoutFormula: 'Weighted rarity table summing to (1 - edge) EV',
    fairnessAlgo: 'HMAC-SHA256 float mapped across cumulative drop weights',
    controls: [
      { key: 'tier', label: 'Pack Tier', type: 'select', defaultValue: 'standard', options: ['bronze', 'standard', 'gold', 'apex'] },
    ],
  },
  {
    id: 'flappy',
    name: 'Flappy',
    category: 'Arcade',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 500,
    minBet: 0.1,
    maxBet: 2500,
    volatility: 'High',
    playable: true,
    description: 'Navigate timed gate checkpoints to build multipliers and exit before impact.',
    payoutFormula: 'Checkpoint compound factor calibrated to 99% RTP',
    fairnessAlgo: 'HMAC-SHA256 gate survival seed sequence',
    controls: [
      { key: 'mode', label: 'Flight Pace', type: 'select', defaultValue: 'normal', options: ['normal', 'turbo'] },
    ],
  },
  {
    id: 'lines',
    name: 'Lines',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 10000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Trigger multi-lane probability sliders simultaneously in one combined bet.',
    payoutFormula: 'Composite lane multiplier scaled to (1 - edge)',
    fairnessAlgo: 'Multi-cursor HMAC-SHA256 float array',
    controls: [
      { key: 'lanes', label: 'Active Lines', type: 'slider', defaultValue: 3, min: 1, max: 5 },
    ],
  },
  {
    id: 'blitz',
    name: 'Blitz',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 500,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'High-speed multi-round streak runner combining instant dice and multiplier boosts.',
    payoutFormula: 'Geometric streak product with cashout cap',
    fairnessAlgo: 'HMAC-SHA256 rapid nonce increment stream',
    controls: [
      { key: 'rounds', label: 'Burst Length', type: 'slider', defaultValue: 5, min: 1, max: 20 },
    ],
  },
  {
    id: 'snakes',
    name: 'Snakes',
    category: 'Grid & Board',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 1850000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Extreme',
    playable: true,
    description: 'Roll twin dice around a looped multiplier board avoiding snake hazard tiles.',
    payoutFormula: 'Board tile expected survival factor adjusted to 98% RTP',
    fairnessAlgo: 'Twin 1–6 dice derived from HMAC-SHA256 bytes',
    controls: [
      { key: 'difficulty', label: 'Board Risk', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard', 'expert', 'master'] },
    ],
  },
  {
    id: 'slide',
    name: 'Slide',
    category: 'Crash & Curve',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 1000000,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Extreme',
    playable: true,
    description: 'Multiplayer horizontal multiplier tape stopping on the winning card.',
    payoutFormula: 'Target hit pays exact target multiplier',
    fairnessAlgo: 'Shared round seed hash-chain mapped to multiplier tape',
    controls: [
      { key: 'target', label: 'Target Multiplier', type: 'number', defaultValue: 2.5, min: 1.01, max: 100000 },
    ],
  },
  {
    id: 'flip',
    name: 'Flip',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1048576,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Medium',
    playable: true,
    description: 'Call heads or tails across consecutive coin flips to double your payout.',
    payoutFormula: '(1 - edge/100) * 2^streak',
    fairnessAlgo: 'Single-bit parity from HMAC-SHA256 stream per flip',
    controls: [
      { key: 'side', label: 'Coin Side', type: 'select', defaultValue: 'heads', options: ['heads', 'tails'] },
    ],
  },
  {
    id: 'slice',
    name: 'Slice',
    category: 'Arcade',
    rtp: 98.5,
    houseEdge: 1.5,
    maxMultiplier: 2500,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Cut incoming targets for additive multipliers while dodging hazard blades.',
    payoutFormula: 'Per-slice hit chance inverse weighted to RTP',
    fairnessAlgo: 'HMAC-SHA256 target array per wave',
    controls: [
      { key: 'difficulty', label: 'Difficulty', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard'] },
    ],
  },
  {
    id: 'marble-race',
    name: 'Marble Race',
    category: 'Arcade',
    rtp: 97.5,
    houseEdge: 2.5,
    maxMultiplier: 20,
    minBet: 0.1,
    maxBet: 2500,
    volatility: 'Medium',
    playable: true,
    description: 'Back a colored marble in a simulated obstacle sprint to the finish gate.',
    payoutFormula: 'Track probability odds scaled to 97.5% RTP',
    fairnessAlgo: 'Deterministic physics step seed from HMAC-SHA256',
    controls: [
      { key: 'marble', label: 'Marble Lane', type: 'select', defaultValue: 'amber', options: ['amber', 'crimson', 'orange', 'obsidian', 'ivory'] },
    ],
  },
  {
    id: 'moles',
    name: 'Moles',
    category: 'Grid & Board',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 5000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Strike active holes in a grid round before traps spring shut.',
    payoutFormula: 'Sequential pick odds calibrated to 99% RTP',
    fairnessAlgo: 'HMAC-SHA256 hole index selection per round',
    controls: [
      { key: 'holes', label: 'Hazard Count', type: 'slider', defaultValue: 2, min: 1, max: 6 },
    ],
  },
  {
    id: 'cash-hunt',
    name: 'Cash Hunt',
    category: 'Grid & Board',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 500,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Pick a concealed target on a shuffled multiplier wall to reveal your prize.',
    payoutFormula: 'Mean of shuffled board multipliers equals (1 - edge)',
    fairnessAlgo: 'Fisher-Yates wall shuffle seeded by HMAC-SHA256',
    controls: [
      { key: 'boardSize', label: 'Wall Size', type: 'select', defaultValue: '5x5', options: ['4x4', '5x5', '6x6'] },
    ],
  },
  {
    id: 'pump',
    name: 'Pump',
    category: 'Crash & Curve',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 3203384,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Inflate the pressure chamber step-by-step; bank your multiplier before it bursts.',
    payoutFormula: 'Sequential burst-avoidance odds mapped to difficulty curve',
    fairnessAlgo: 'HMAC-SHA256 pop threshold integer in [1, maxPumps]',
    controls: [
      { key: 'difficulty', label: 'Pressure Risk', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard', 'expert'] },
    ],
  },
  {
    id: 'russian-roulette',
    name: 'Russian Roulette',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 5.94,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Load 1 to 5 live chambers in a 6-slot cylinder and spin for survival multipliers.',
    payoutFormula: '(1 - edge/100) * 6 / (6 - bullets)',
    fairnessAlgo: 'HMAC-SHA256 integer modulo 6',
    controls: [
      { key: 'bullets', label: 'Live Chambers', type: 'slider', defaultValue: 1, min: 1, max: 5 },
    ],
  },
  {
    id: 'darts',
    name: 'Darts',
    category: 'Arcade',
    rtp: 98.0,
    houseEdge: 2.0,
    maxMultiplier: 500,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Medium',
    playable: true,
    description: 'Throw provably-fair darts onto concentric radial multiplier rings.',
    payoutFormula: 'Ring area ratio weighted to (1 - edge) EV',
    fairnessAlgo: 'HMAC-SHA256 polar radius + angle pair',
    controls: [
      { key: 'difficulty', label: 'Board Layout', type: 'select', defaultValue: 'medium', options: ['easy', 'medium', 'hard', 'expert'] },
    ],
  },
  {
    id: 'dragon-slayer',
    name: 'Dragon Slayer',
    category: 'Arcade',
    rtp: 98.5,
    houseEdge: 1.5,
    maxMultiplier: 2000,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'High',
    playable: true,
    description: 'Choose strike intensity against escalating shields to claim treasure multipliers.',
    payoutFormula: 'Shield-break probability inverse scaled to 98.5% RTP',
    fairnessAlgo: 'HMAC-SHA256 damage roll against boss HP threshold',
    controls: [
      { key: 'stance', label: 'Attack Stance', type: 'select', defaultValue: 'balanced', options: ['safe', 'balanced', 'critical'] },
    ],
  },
  {
    id: 'rock-paper-scissors',
    name: 'Rock Paper Scissors',
    category: 'Instant',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 1024,
    minBet: 0.1,
    maxBet: 5000,
    volatility: 'Low',
    playable: true,
    description: 'Classic three-way throw with push refunds and streak multiplier chaining.',
    payoutFormula: 'Win 1.98x per step; Draw 1.0x; Loss 0.0x',
    fairnessAlgo: 'HMAC-SHA256 integer modulo 3',
    controls: [
      { key: 'throw', label: 'Selection', type: 'select', defaultValue: 'rock', options: ['rock', 'paper', 'scissors'] },
    ],
  },
  {
    id: 'trenball',
    name: 'Trenball',
    category: 'Crash & Curve',
    rtp: 99.0,
    houseEdge: 1.0,
    maxMultiplier: 10.0,
    minBet: 0.1,
    maxBet: 10000,
    volatility: 'Medium',
    playable: true,
    description: 'Bet Red (<2x), Green (≥2x), or Moon (≥10x) on live crash round outcomes.',
    payoutFormula: 'Red 1.96x; Green 2.00x; Moon 10.00x',
    fairnessAlgo: 'Derived directly from Crash round hash-chain outcome',
    controls: [
      { key: 'bucket', label: 'Outcome Band', type: 'select', defaultValue: 'green', options: ['red', 'green', 'moon'] },
    ],
  },
  {
    id: 'dragon-tiger',
    name: 'Dragon Tiger',
    category: 'Table & Cards',
    rtp: 96.27,
    houseEdge: 3.73,
    maxMultiplier: 11.0,
    minBet: 0.5,
    maxBet: 10000,
    volatility: 'Low',
    playable: true,
    description: 'Single-card showdown between Dragon and Tiger hands plus optional Tie bet.',
    payoutFormula: 'Dragon/Tiger 2.0x (50% push on tie); Tie 11.0x',
    fairnessAlgo: 'Two-card HMAC-SHA256 deal index stream',
    controls: [
      { key: 'side', label: 'Bet Side', type: 'select', defaultValue: 'dragon', options: ['dragon', 'tiger', 'tie'] },
    ],
  },
];

export const GAME_CATEGORIES: ('All' | GameCategory)[] = [
  'All',
  'Instant',
  'Grid & Board',
  'Crash & Curve',
  'Table & Cards',
  'Arcade',
];

export const CORE_UI_LAYOUT_SCHEMA = {
  architecture: 'Three-zone Originals Shell',
  sidebar: {
    position: 'left-fixed',
    widthPx: 248,
    collapsibleMobile: true,
    sections: [
      { id: 'lobby', label: 'Originals Lobby' },
      { id: 'play', label: 'Playable Arena' },
      { id: 'payouts', label: 'Payout Matrix' },
      { id: 'theme', label: 'Theme & Color Patch' },
      { id: 'fairness', label: 'Provably Fair' },
      { id: 'export', label: 'Export Plugin' },
      { id: 'admin', label: 'Admin Console', restrictedTo: 'syeedly@gmail.com' },
    ],
  },
  header: {
    heightPx: 64,
    zones: ['Brand / Route Breadcrumb', 'Wallet & Demo Balance', 'Account & Sign In'],
  },
  gameStage: {
    layout: 'split-bet-slip',
    betSlipWidthPx: 320,
    controls: ['Bet Amount', 'Half / Double / Max', 'Game Parameters', 'Primary Bet CTA', 'Profit on Win'],
    ledger: 'Bottom Live Bets Table with Verify Action',
  },
  fairnessDrawer: {
    algorithm: 'HMAC-SHA256',
    fields: ['serverSeed', 'clientSeed', 'nonce', 'cursor'],
  },
};
