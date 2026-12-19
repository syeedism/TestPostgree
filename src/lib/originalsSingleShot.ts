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
