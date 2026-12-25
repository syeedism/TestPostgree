/**
 * Originals Kit games that settle in one request (one bet -> one provably-fair outcome).
 * Shared by the server engine, the lobby and the play screen.
 */
export const SINGLE_SHOT_GAMES = [
  { kitId: 'limbo', appGame: 'originals_limbo', label: 'Limbo', defaultEdge: 1 },
  { kitId: 'wheel', appGame: 'originals_wheel', label: 'Wheel', defaultEdge: 1 },
  { kitId: 'keno', appGame: 'originals_keno', label: 'Keno', defaultEdge: 1 },
  { kitId: 'plinko', appGame: 'originals_plinko', label: 'Plinko', defaultEdge: 1 },
  { kitId: 'slide', appGame: 'originals_slide', label: 'Slide', defaultEdge: 2 },
  { kitId: 'flip', appGame: 'originals_flip', label: 'Flip', defaultEdge: 1 },
  { kitId: 'dragon-tiger', appGame: 'originals_dragon_tiger', label: 'Dragon Tiger', defaultEdge: 1 },
  { kitId: 'rock-paper-scissors', appGame: 'originals_rps', label: 'Rock Paper Scissors', defaultEdge: 1 },
  { kitId: 'trenball', appGame: 'originals_trenball', label: 'Trenball', defaultEdge: 1 },
  { kitId: 'darts', appGame: 'originals_darts', label: 'Darts', defaultEdge: 2 },
  { kitId: 'russian-roulette', appGame: 'originals_russian_roulette', label: 'Russian Roulette', defaultEdge: 1 },
  { kitId: 'dragon-slayer', appGame: 'originals_dragon_slayer', label: 'Dragon Slayer', defaultEdge: 1.5 },
  { kitId: 'packs', appGame: 'originals_packs', label: 'Packs', defaultEdge: 1 },
  { kitId: 'marble-race', appGame: 'originals_marble_race', label: 'Marble Race', defaultEdge: 2.5 },
  { kitId: 'baccarat', appGame: 'originals_baccarat', label: 'Baccarat', defaultEdge: 1 },
  { kitId: 'blackjack', appGame: 'originals_blackjack', label: 'Blackjack', defaultEdge: 1 },
  { kitId: 'crash', appGame: 'originals_crash', label: 'Crash', defaultEdge: 1 },
  { kitId: 'flappy', appGame: 'originals_flappy', label: 'Flappy', defaultEdge: 1 },
  { kitId: 'lines', appGame: 'originals_lines', label: 'Lines', defaultEdge: 1 },
  { kitId: 'blitz', appGame: 'originals_blitz', label: 'Blitz', defaultEdge: 1 },
  { kitId: 'slice', appGame: 'originals_slice', label: 'Slice', defaultEdge: 1.5 },
  { kitId: 'moles', appGame: 'originals_moles', label: 'Moles', defaultEdge: 1 },
  { kitId: 'cash-hunt', appGame: 'originals_cash_hunt', label: 'Cash Hunt', defaultEdge: 2 },
  { kitId: 'pump', appGame: 'originals_pump', label: 'Pump', defaultEdge: 2 },
  { kitId: 'studio-slot', appGame: 'originals_slot', label: 'Gilded Hourglass', defaultEdge: 6 },
  { kitId: 'hourglass-vault', appGame: 'originals_vault', label: 'Hourglass Vault', defaultEdge: 6 },
  { kitId: 'hexforge', appGame: 'originals_hexforge', label: 'Hexforge', defaultEdge: 6 },
  { kitId: 'iron-megaways', appGame: 'originals_iron_megaways', label: 'Iron Verdict', defaultEdge: 6 },
  { kitId: 'solar-hive', appGame: 'originals_solar_hive', label: 'Solar Hive', defaultEdge: 6 },
  { kitId: 'vault-breaker', appGame: 'originals_vault_breaker', label: 'Vault Breaker', defaultEdge: 6 },
  { kitId: 'forge-reactor', appGame: 'originals_forge_reactor', label: 'Forge Reactor', defaultEdge: 6 },
  { kitId: 'neon-drum', appGame: 'originals_neon_drum', label: 'Neon Drum', defaultEdge: 6 },
  { kitId: 'golden-keno', appGame: 'originals_golden_keno', label: 'Golden Keno', defaultEdge: 6 },
  // Every newer HourDrop Studio slot. The studio's live engine plays the round from this site's seeds; the edge is
  // fixed by each game's own maths (96.36% RTP), so the admin edge setting does not change these payouts.
  { kitId: 'studio-live', appGame: 'originals_studio_live', label: 'HourDrop Studio', defaultEdge: 3.64 },
] as const;

export type SingleShotAppGame = (typeof SINGLE_SHOT_GAMES)[number]['appGame'];
export type SingleShotKitId = (typeof SINGLE_SHOT_GAMES)[number]['kitId'];

export const SINGLE_SHOT_BY_KIT_ID: Record<string, (typeof SINGLE_SHOT_GAMES)[number]> = Object.fromEntries(
  SINGLE_SHOT_GAMES.map((g) => [g.kitId, g])
);

export const SINGLE_SHOT_APP_GAMES: SingleShotAppGame[] = SINGLE_SHOT_GAMES.map((g) => g.appGame);

export const SINGLE_SHOT_EDGES = Object.fromEntries(
  SINGLE_SHOT_GAMES.map((g) => [g.appGame, g.defaultEdge])
) as Record<SingleShotAppGame, number>;

export const SINGLE_SHOT_LABELS = Object.fromEntries(
  SINGLE_SHOT_GAMES.map((g) => [g.appGame, g.label])
) as Record<SingleShotAppGame, string>;

/**
 * Originals Kit games played over several requests (start -> step... -> cash out). The server keeps the
 * round in `user.activeOriginals`, so a restart never loses a staked round.
 */
export const STEPWISE_GAMES = [
  { kitId: 'mines', appGame: 'originals_mines', label: 'Mines', defaultEdge: 1 },
  { kitId: 'hilo', appGame: 'originals_hilo', label: 'Hilo', defaultEdge: 1 },
  { kitId: 'chicken', appGame: 'originals_chicken', label: 'Chicken', defaultEdge: 1 },
  { kitId: 'dragon-tower', appGame: 'originals_dragon_tower', label: 'Dragon Tower', defaultEdge: 2 },
  { kitId: 'snakes', appGame: 'originals_snakes', label: 'Snakes', defaultEdge: 2 },
  { kitId: 'snakes-ladders', appGame: 'originals_snakes_ladders', label: 'Snakes & Ladders', defaultEdge: 6 },
] as const;

export type StepwiseAppGame = (typeof STEPWISE_GAMES)[number]['appGame'];
export type StepwiseKitId = (typeof STEPWISE_GAMES)[number]['kitId'];

export const STEPWISE_BY_KIT_ID: Record<string, (typeof STEPWISE_GAMES)[number]> = Object.fromEntries(
  STEPWISE_GAMES.map((g) => [g.kitId, g])
);
export const STEPWISE_APP_GAMES: StepwiseAppGame[] = STEPWISE_GAMES.map((g) => g.appGame);
export const STEPWISE_EDGES = Object.fromEntries(STEPWISE_GAMES.map((g) => [g.appGame, g.defaultEdge])) as Record<
  StepwiseAppGame,
  number
>;
export const STEPWISE_LABELS = Object.fromEntries(STEPWISE_GAMES.map((g) => [g.appGame, g.label])) as Record<
  StepwiseAppGame,
  string
>;

/** Every Originals-kit game that runs on the server (single-shot + stepwise). */
export type OriginalsAppGame = SingleShotAppGame | StepwiseAppGame;
export const KIT_APP_GAME_BY_KIT_ID: Record<string, OriginalsAppGame> = Object.fromEntries([
  ...SINGLE_SHOT_GAMES.map((g) => [g.kitId, g.appGame]),
  ...STEPWISE_GAMES.map((g) => [g.kitId, g.appGame]),
]);
export const ALL_KIT_EDGES = { ...SINGLE_SHOT_EDGES, ...STEPWISE_EDGES } as Record<OriginalsAppGame, number>;
export const ALL_KIT_LABELS = { ...SINGLE_SHOT_LABELS, ...STEPWISE_LABELS } as Record<OriginalsAppGame, string>;
