import type { PatternSlotId, SlotDefinition } from './types.ts';

export const BET_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export const SLOT_CATALOG: SlotDefinition[] = [
  {
    id: 'iron-megaways',
    title: 'Iron Verdict',
    subtitle: 'Megaways Tribunal',
    patternTag: 'megaways',
    mechanicName: 'Megaways™',
    mechanicSummary: 'Dynamic 2–7 row reels + sliding top horizontal tracker up to 117,649 ways and cascading multipliers.',
    gridLabel: '6 Dynamic Reels · 117,649 Ways',
    filterGroup: 'ways',
    volatility: 5,
    rtp: '96.42%',
    maxWinLabel: '20,000×',
    bonusName: 'Supreme Avalanche',
    bonusBuyMultiplier: 100,
    bonusSpins: 10,
    accent: '#f2b824',
    accentSecondary: '#c8372d',
    theme: {
      bgPrimary: '#0e0b0a',
      bgSecondary: '#1c1311',
      frameBg: '#120e0d',
      frameBorder: '#9b6423',
      cellBg: '#1a1412',
      cellAltBg: '#211814',
      accent: '#f2b824',
      accentSecondary: '#c8372d',
      accentText: '#140c08',
      glowRgba: 'rgba(242, 184, 36, 0.24)',
    },
    symbols: [
      { id: 'iv_10', label: '10', tier: 'low', pays: [0.15, 0.35, 0.7, 1.2], weight: 22, color: '#a8a29e' },
      { id: 'iv_j', label: 'J', tier: 'low', pays: [0.15, 0.35, 0.8, 1.4], weight: 21, color: '#cbd5e1' },
      { id: 'iv_q', label: 'Q', tier: 'low', pays: [0.2, 0.45, 0.9, 1.6], weight: 20, color: '#d97706' },
      { id: 'iv_k', label: 'K', tier: 'low', pays: [0.2, 0.5, 1.1, 2], weight: 19, color: '#ea580c' },
      { id: 'iv_a', label: 'A', tier: 'low', pays: [0.25, 0.6, 1.3, 2.5], weight: 18, color: '#ef4444' },
      { id: 'iv_gavel', label: 'Iron Gavel', tier: 'mid', pays: [0.4, 1.0, 2.4, 5], weight: 13, color: '#e2e8f0' },
      { id: 'iv_scale', label: 'Brass Scale', tier: 'mid', pays: [0.6, 1.5, 3.6, 8], weight: 11, color: '#facc15' },
      { id: 'iv_crest', label: 'Wax Seal', tier: 'high', pays: [1.0, 2.6, 6, 14], weight: 8.5, color: '#dc2626' },
      { id: 'iv_enforcer', label: 'Warden', tier: 'high', pays: [1.5, 4, 10, 25], weight: 6.5, color: '#f59e0b' },
      { id: 'iv_wild', label: 'Wild Badge', tier: 'wild', pays: [0, 0, 0, 0], weight: 5, color: '#f2b824' },
      { id: 'iv_scatter', label: 'Verdict', tier: 'scatter', pays: [0, 0, 0, 0], weight: 2.2, color: '#ef4444' },
    ],
    features: [
      { title: 'Variable Heights', detail: 'Each of the 6 reels randomly lands 2 to 7 symbols tall every spin, generating up to 117,649 ways to win.' },
      { title: 'Horizontal Top Tracker', detail: 'A sliding 4-tile bonus reel feeds extra matching symbols and Wilds into reels 2, 3, 4, and 5.' },
      { title: 'Avalanche Multiplier', detail: 'Winning symbols explode and new tiles tumble in while the reaction multiplier climbs +1× every consecutive hit.' },
    ],
  },
  {
    id: 'solar-hive',
    title: 'Solar Hive',
    subtitle: 'Hexagonal Core Matrix',
    patternTag: 'hexagonal',
    mechanicName: 'Hex Honeycomb',
    mechanicSummary: 'True 19-tile interlocking hexagon grid with 6-direction cluster bursts and escalating core multiplier.',
    gridLabel: '19 Hex Honeycomb · 6-Way Clusters',
    filterGroup: 'cluster',
    volatility: 4,
    rtp: '96.36%',
    maxWinLabel: '15,000×',
    bonusName: 'Solar Swarm',
    bonusBuyMultiplier: 100,
    bonusSpins: 10,
    accent: '#38bdf8',
    accentSecondary: '#f2b824',
    theme: {
      bgPrimary: '#070e14',
      bgSecondary: '#0c1c28',
      frameBg: '#0a141d',
      frameBorder: '#0284c7',
      cellBg: '#10212e',
      cellAltBg: '#132838',
      accent: '#38bdf8',
      accentSecondary: '#f2b824',
      accentText: '#04121d',
      glowRgba: 'rgba(56, 189, 248, 0.25)',
    },
    symbols: [
      { id: 'sh_amber', label: 'Amber Hex', tier: 'low', pays: [0.35, 1.0, 2.8, 7], weight: 22, color: '#f59e0b' },
      { id: 'sh_cyan', label: 'Plasma Hex', tier: 'low', pays: [0.35, 1.1, 3.0, 8], weight: 21, color: '#38bdf8' },
      { id: 'sh_emerald', label: 'Prism Hex', tier: 'low', pays: [0.4, 1.2, 3.4, 9], weight: 20, color: '#34d399' },
      { id: 'sh_ruby', label: 'Core Ruby', tier: 'mid', pays: [0.65, 1.8, 5, 14], weight: 15, color: '#fb7185' },
      { id: 'sh_drone', label: 'Drone', tier: 'mid', pays: [0.9, 2.5, 7, 20], weight: 12, color: '#facc15' },
      { id: 'sh_sun', label: 'Solar Orb', tier: 'high', pays: [1.5, 4.2, 12, 34], weight: 9, color: '#fb923c' },
      { id: 'sh_wild', label: 'Wild Hive', tier: 'wild', pays: [0, 0, 0, 0], weight: 6, color: '#fef08a' },
      { id: 'sh_scatter', label: 'Queen', tier: 'scatter', pays: [0, 0, 0, 0], weight: 2.3, color: '#f2b824' },
    ],
    features: [
      { title: 'True Hexagonal Adjacency', detail: 'Every tile borders up to 6 neighbors in a 3-4-5-4-3 honeycomb, allowing sweeping ring and diagonal clusters.' },
      { title: 'Radial Flip Cascades', detail: 'Winning clusters pulse with hexagonal energy and clear out while fresh tiles flip radially into the hive.' },
      { title: 'Hive Core Multiplier', detail: 'Every cascade doubles up the glowing Hive Multiplier gauge (×1 → ×2 → ×4 → ×8 → ×16).' },
    ],
  },
  {
    id: 'vault-breaker',
    title: 'Vault Breaker',
    subtitle: 'Hold & Win Jackpot Vault',
    patternTag: 'holdnwin',
    mechanicName: 'Hold & Win',
    mechanicSummary: 'Lock cash orbs, Collector drills, and 4 fixed Jackpots (Mini to 1,000× Grand) inside a 3-respin vault.',
    gridLabel: '5×3 Cash Vault · 4 Jackpots',
    filterGroup: 'holdnwin',
    volatility: 4,
    rtp: '96.32%',
    maxWinLabel: '5,000×',
    bonusName: 'Vault Lock Bonus',
    bonusBuyMultiplier: 80,
    bonusSpins: 3,
    accent: '#10b981',
    accentSecondary: '#f2b824',
    theme: {
      bgPrimary: '#060f0b',
      bgSecondary: '#0c2017',
      frameBg: '#091611',
      frameBorder: '#b48723',
      cellBg: '#10241b',
      cellAltBg: '#142c21',
      accent: '#10b981',
      accentSecondary: '#f2b824',
      accentText: '#04140d',
      glowRgba: 'rgba(16, 185, 129, 0.25)',
    },
    symbols: [
      { id: 'gv_10', label: '10', tier: 'low', pays: [0.2, 0.5, 1.2], weight: 22, color: '#94a3b8' },
      { id: 'gv_j', label: 'J', tier: 'low', pays: [0.2, 0.6, 1.5], weight: 21, color: '#cbd5e1' },
      { id: 'gv_q', label: 'Q', tier: 'low', pays: [0.3, 0.8, 2.0], weight: 20, color: '#fde68a' },
      { id: 'gv_k', label: 'K', tier: 'low', pays: [0.4, 1.0, 2.5], weight: 19, color: '#f2b824' },
      { id: 'gv_key', label: 'Vault Key', tier: 'mid', pays: [0.8, 2.2, 6], weight: 14, color: '#f59e0b' },
      { id: 'gv_watch', label: 'Chronograph', tier: 'mid', pays: [1.2, 3.5, 9], weight: 11, color: '#10b981' },
      { id: 'gv_bag', label: 'Gold Case', tier: 'high', pays: [2, 6, 16], weight: 8, color: '#facc15' },
      { id: 'gv_diamond', label: 'Crown Gem', tier: 'high', pays: [3, 9, 25], weight: 6, color: '#38bdf8' },
    ],
    features: [
      { title: 'Lock & Respin Vault', detail: 'Land 5+ Cash Orbs to freeze them on the 5×3 grid and trigger 3 respins. Every new orb resets respins back to 3.' },
      { title: '4 Fixed Jackpots', detail: 'Crack Mini (25×), Minor (50×), and Major (250×) orbs directly—or fill all 15 slots to burst the 1,000× Grand Jackpot.' },
      { title: 'Collector Drill Orbs', detail: 'When a Collector orb drops, it vacuums every locked orb value into itself instantly for explosive stacking.' },
    ],
  },
  {
    id: 'forge-reactor',
    title: 'Forge Reactor',
    subtitle: '7×7 Mega-Cluster Energy Core',
    patternTag: 'reactor',
    mechanicName: '7×7 Charge Meter',
    mechanicSummary: 'Giant 7×7 tumbling grid powering a live 4-stage side reactor that unleashes Nova Blasts and Mega Wilds.',
    gridLabel: '7×7 Mega Grid · 4 Reactor Stages',
    filterGroup: 'cluster',
    volatility: 5,
    rtp: '96.28%',
    maxWinLabel: '12,000×',
    bonusName: 'Overdrive Core',
    bonusBuyMultiplier: 110,
    bonusSpins: 8,
    accent: '#fb923c',
    accentSecondary: '#a3e635',
    theme: {
      bgPrimary: '#110a07',
      bgSecondary: '#22130c',
      frameBg: '#160d09',
      frameBorder: '#c2410c',
      cellBg: '#1f130d',
      cellAltBg: '#261710',
      accent: '#fb923c',
      accentSecondary: '#a3e635',
      accentText: '#140904',
      glowRgba: 'rgba(251, 146, 60, 0.26)',
    },
    symbols: [
      { id: 'fs_nut', label: 'Hex Nut', tier: 'low', pays: [0.25, 0.6, 1.5, 4], weight: 22, color: '#94a3b8' },
      { id: 'fs_gear', label: 'Pinion', tier: 'low', pays: [0.3, 0.75, 1.8, 5], weight: 21, color: '#cbd5e1' },
      { id: 'fs_ingot', label: 'Copper Bar', tier: 'low', pays: [0.4, 1.0, 2.5, 7], weight: 19, color: '#e26a2c' },
      { id: 'fs_anvil', label: 'Anvil', tier: 'mid', pays: [0.7, 1.8, 5, 14], weight: 15, color: '#38bdf8' },
      { id: 'fs_furnace', label: 'Crucible', tier: 'mid', pays: [1.0, 2.6, 7.5, 22], weight: 12, color: '#f97316' },
      { id: 'fs_crown', label: 'Molten Core', tier: 'high', pays: [1.8, 5, 14, 42], weight: 9, color: '#facc15' },
      { id: 'fs_hammer', label: 'Mega Wild', tier: 'wild', pays: [0, 0, 0, 0], weight: 3.5, color: '#a3e635' },
    ],
    features: [
      { title: '4-Stage Reactor Pipe', detail: 'Every popped symbol fills the live side reactor tube. At 8, 16, 24, and 32 charge it fires a board modifier.' },
      { title: 'Chain Modifiers', detail: 'Stage 1: Nova Blast · Stage 2: Cross Zap · Stage 3: Wild Drop · Stage 4: 2×2 Mega Core Slam.' },
      { title: 'Massive 7×7 Cascades', detail: '49 symbols drop simultaneously so a single cluster can chain into massive full-board reactions.' },
    ],
  },
  {
    id: 'neon-drum',
    title: 'Neon Drum',
    subtitle: '3×3 Arcade + Multiplier Wheel',
    patternTag: 'drum',
    mechanicName: '3×3 + Mult Drum',
    mechanicSummary: 'Chunky 3×3 retro arcade stepper paired with a giant 4th vertical Multiplier Drum up to ×100.',
    gridLabel: '3×3 Stepper · ×100 Side Drum',
    filterGroup: 'ways',
    volatility: 4,
    rtp: '96.35%',
    maxWinLabel: '10,000×',
    bonusName: 'Hyper Nudge',
    bonusBuyMultiplier: 90,
    bonusSpins: 8,
    accent: '#e879f9',
    accentSecondary: '#2dd4bf',
    theme: {
      bgPrimary: '#0c0713',
      bgSecondary: '#1b0f2a',
      frameBg: '#120a1c',
      frameBorder: '#a21caf',
      cellBg: '#1a0e26',
      cellAltBg: '#221330',
      accent: '#e879f9',
      accentSecondary: '#2dd4bf',
      accentText: '#16051a',
      glowRgba: 'rgba(232, 121, 249, 0.28)',
    },
    symbols: [
      { id: 'nc_10', label: '10', tier: 'low', pays: [0.5], weight: 22, color: '#94a3b8' },
      { id: 'nc_j', label: 'J', tier: 'low', pays: [0.75], weight: 21, color: '#67e8f9' },
      { id: 'nc_q', label: 'Q', tier: 'low', pays: [1.0], weight: 19, color: '#f0abfc' },
      { id: 'nc_joy', label: 'Joystick', tier: 'mid', pays: [2.0], weight: 15, color: '#2dd4bf' },
      { id: 'nc_tape', label: 'Cassette', tier: 'mid', pays: [3.2], weight: 13, color: '#f472b6' },
      { id: 'nc_cup', label: 'Neon Shake', tier: 'high', pays: [5.5], weight: 10, color: '#38bdf8' },
      { id: 'nc_crown', label: 'Star Ticket', tier: 'high', pays: [10], weight: 7, color: '#facc15' },
      { id: 'nc_wild', label: 'WILD CORE', tier: 'wild', pays: [18], weight: 5.5, color: '#2dd4bf' },
    ],
    features: [
      { title: '4th Vertical Multiplier Drum', detail: 'After the 3 main stepper reels clunk in, the giant right-hand drum locks a live multiplier from ×1 up to ×100.' },
      { title: '5 Classic Arcade Lines', detail: 'Three horizontal rows and both diagonals pay left-to-right and get multiplied by the locked drum value.' },
      { title: 'Hyper Nudge Respin', detail: 'Near-misses can trigger a glowing neon nudge shifting the center drum onto a huge multiplier.' },
    ],
  },
];

export const SLOT_MAP: Record<PatternSlotId, SlotDefinition> = SLOT_CATALOG.reduce(
  (acc, slot) => {
    acc[slot.id] = slot;
    return acc;
  },
  {} as Record<PatternSlotId, SlotDefinition>
);

const LEGACY_REDIRECTS: Record<string, PatternSlotId> = {
  'iron-verdict': 'iron-megaways',
  'acid-pulse': 'solar-hive',
  'golden-vault': 'vault-breaker',
  'forge-stacks': 'forge-reactor',
  'neon-claw': 'neon-drum',
};

export function getSlotById(id: string | null | undefined): SlotDefinition | null {
  if (!id) return null;
  const resolved = LEGACY_REDIRECTS[id] ?? id;
  return SLOT_CATALOG.find((s) => s.id === resolved) ?? null;
}

/**
 * Pay-table calibration. The original demo tables returned far more than 100%; each slot's symbol pays are
 * multiplied by this factor (tuned with `scripts/studio-rtp.ts`) so the shipped math sits near 94% RTP.
 */
export const STUDIO_PAY_SCALE: Record<PatternSlotId, number> = {
  'iron-megaways': 0.135,
  'solar-hive': 0.256,
  'vault-breaker': 5,
  'forge-reactor': 1.72,
  'neon-drum': 0.39,
};
const BASE_PAYS = new Map<string, number[]>();
export function setStudioPayScale(id: PatternSlotId, factor: number): void {
  STUDIO_PAY_SCALE[id] = factor;
  for (const sym of SLOT_MAP[id].symbols) {
    const key = `${id}:${sym.id}`;
    if (!BASE_PAYS.has(key)) BASE_PAYS.set(key, [...sym.pays]);
    sym.pays = BASE_PAYS.get(key)!.map((p) => Math.round(p * factor * 10000) / 10000);
  }
}
for (const id of Object.keys(STUDIO_PAY_SCALE) as PatternSlotId[]) setStudioPayScale(id, STUDIO_PAY_SCALE[id]);
