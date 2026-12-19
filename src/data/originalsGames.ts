import { ORIGINALS_CATALOG, type PlayableGameId } from './originalsCatalog';

const EXISTING_GAMES = {
  dice: 'originals_dice',
  mines: 'mines',
  crash: 'crash',
  limbo: 'limbo',
  keno: 'keno',
  blackjack: 'blackjack',
  baccarat: 'baccarat',
  'dragon-tower': 'tower',
  slide: 'slide',
  flip: 'coin_flip',
} as const;

export type NewOriginalId = Exclude<PlayableGameId, keyof typeof EXISTING_GAMES>;

export function isNewOriginal(id: unknown): id is NewOriginalId {
  return typeof id === 'string' && Object.hasOwn(NEW_ORIGINAL_LABELS, id);
}

export function originalsGameRoute(id: PlayableGameId) {
  return Object.hasOwn(EXISTING_GAMES, id)
    ? EXISTING_GAMES[id as keyof typeof EXISTING_GAMES]
    : id as NewOriginalId;
}

const newGames = ORIGINALS_CATALOG.filter(
  (game): game is typeof game & { id: NewOriginalId } => !Object.hasOwn(EXISTING_GAMES, game.id)
);

export const NEW_ORIGINAL_LABELS = Object.fromEntries(newGames.map(({id, name}) => [id, name])) as Record<NewOriginalId, string>;
export const NEW_ORIGINAL_EDGES = Object.fromEntries(newGames.map(({id, houseEdge}) => [id, houseEdge])) as Record<NewOriginalId, number>;
export const NEW_ORIGINAL_IDS = newGames.map(({id}) => id);
