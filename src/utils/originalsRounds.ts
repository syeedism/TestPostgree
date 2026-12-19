import type { NewOriginalId } from '../data/originalsGames';
import { binomial, calcPlinkoMultipliers, calcWheelSegments } from './payoutMath';

type Choice = string | number;
export type OriginalOptions = Record<string, Choice>;
type Field = { key: string; label: string; values: readonly Choice[]; initial: Choice };
type Spec = { rule: string; mode: 'drop' | 'spin' | 'cards' | 'track' | 'grid' | 'target'; icon: string; fields: Field[] };
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => i + from);
const choice = (key: string, label: string, values: readonly Choice[], initial = values[0]): Field => ({ key, label, values, initial });
const risk = choice('risk', 'Risk', ['low', 'medium', 'high'], 'medium');
const difficulty = choice('difficulty', 'Difficulty', ['easy', 'medium', 'hard'], 'medium');
const extended = choice('difficulty', 'Difficulty', ['easy', 'medium', 'hard', 'expert'], 'medium');
const steps = (label: string, max: number, initial: number) => choice('steps', label, numbers(1, max), initial);
const cardRanks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const marbles = ['amber', 'crimson', 'orange', 'obsidian', 'ivory'];
const throws = ['rock', 'paper', 'scissors'];

// Version 1 is used to replay settled bets. Keep these fields and the evaluator stable.
export const ORIGINAL_ROUNDS: Record<NewOriginalId, Spec> = {
  plinko: { rule: 'Drop a ball through the pegs. Its landing pocket sets the payout.', mode: 'drop', icon: '◉', fields: [risk, choice('rows', 'Rows', [8, 12, 16], 12)] },
  wheel: { rule: 'Spin the wheel and collect the multiplier on the landing segment.', mode: 'spin', icon: '✺', fields: [risk, choice('segments', 'Segments', [10, 20, 30], 20)] },
  hilo: { rule: 'Choose a reference rank and predict the next card. Equal ranks return your wager.', mode: 'cards', icon: '♠', fields: [choice('rank', 'Reference rank', cardRanks, '7'), choice('call', 'Prediction', ['higher', 'lower'])] },
  chicken: { rule: 'Choose how many lanes to cross. Every lane must be clear to collect.', mode: 'track', icon: '🐔', fields: [difficulty, steps('Lanes to cross', 10, 3)] },
  packs: { rule: 'Open a pack. Each tier has its own drop odds and multipliers.', mode: 'cards', icon: '▤', fields: [choice('tier', 'Pack', ['bronze', 'standard', 'gold', 'apex'], 'standard')] },
  flappy: { rule: 'Set a gate target before takeoff. Earn a payout by reaching it.', mode: 'track', icon: '🐦', fields: [choice('pace', 'Flight pace', ['normal', 'turbo']), steps('Gates to clear', 12, 4)] },
  lines: { rule: 'Every active line must roll below the selected chance to pay.', mode: 'track', icon: '≋', fields: [steps('Active lines', 5, 3), choice('chance', 'Chance per line (%)', [20, 35, 50, 65, 80], 50)] },
  blitz: { rule: 'Your burst pays when all of its dice rolls succeed. Each roll has a 55% chance.', mode: 'track', icon: '⚡', fields: [steps('Rolls in burst', 20, 5)] },
  snakes: { rule: 'Roll two dice to move around the board. Land away from a snake tile to collect.', mode: 'grid', icon: '🐍', fields: [choice('difficulty', 'Board risk', ['easy', 'medium', 'hard', 'expert', 'master'], 'medium')] },
  slice: { rule: 'Set the number of cuts. Each target must be sliced cleanly to collect.', mode: 'track', icon: '✂', fields: [difficulty, steps('Targets to slice', 8, 3)] },
  'marble-race': { rule: 'Pick one of five marbles. Collect if yours reaches the finish first.', mode: 'track', icon: '●', fields: [choice('marble', 'Marble', marbles)] },
  moles: { rule: 'Pick a hole on the board. Collect if the hole contains a mole instead of a trap.', mode: 'grid', icon: '⬡', fields: [choice('holes', 'Trap count', numbers(1, 6), 2), choice('tile', 'Hole', numbers(1, 9))] },
  'cash-hunt': { rule: 'Pick a concealed tile. Its hidden multiplier sets the payout.', mode: 'grid', icon: '◆', fields: [choice('size', 'Wall size', [4, 5, 6], 5), choice('tile', 'Tile', numbers(1, 36))] },
  pump: { rule: 'Set how far to inflate. The chamber must survive that many pumps to cash out.', mode: 'target', icon: '◌', fields: [extended, steps('Pumps before cashout', 11, 4)] },
  'russian-roulette': { rule: 'Choose how many of the six slots are traps. The wheel pays when it stops on a safe slot.', mode: 'spin', icon: '✸', fields: [choice('traps', 'Trap slots', numbers(1, 5))] },
  darts: { rule: 'Throw at concentric rings. Inner rings have higher multipliers and are harder to hit.', mode: 'target', icon: '◎', fields: [extended] },
  'dragon-slayer': { rule: 'Choose a strike. A harder strike is less likely to break the shield and pays more when it does.', mode: 'target', icon: '◇', fields: [choice('stance', 'Strike', ['safe', 'balanced', 'critical'], 'balanced')] },
  'rock-paper-scissors': { rule: 'Choose your throw. A win pays the shown multiplier; a draw refunds your stake.', mode: 'cards', icon: '✌', fields: [choice('throw', 'Your throw', throws)] },
  trenball: { rule: 'Predict your own round’s crash result: Red below 2×, Green 2× or above, or Moon 10× or above.', mode: 'track', icon: '↗', fields: [choice('bucket', 'Crash band', ['red', 'green', 'moon'], 'green')] },
  'dragon-tiger': { rule: 'Back the higher card or a tie. If the cards tie, Dragon and Tiger bets return half your stake.', mode: 'cards', icon: '♣', fields: [choice('side', 'Bet side', ['dragon', 'tiger', 'tie'])] },
};

export function getOriginalFields(game: NewOriginalId, options: OriginalOptions = {}): Field[] {
  return ORIGINAL_ROUNDS[game].fields.map((field) => game === 'cash-hunt' && field.key === 'tile'
    ? { ...field, values: numbers(1, Number(options.size ?? 5) ** 2) }
    : field);
}

export function readOriginalOptions(game: NewOriginalId, input: unknown): OriginalOptions {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Choose the round settings.');
  const values = input as OriginalOptions;
  // Validate size before it can determine the number of tiles.
  const options: OriginalOptions = {};
  for (const field of ORIGINAL_ROUNDS[game].fields) {
    if (!Object.hasOwn(values, field.key) || !field.values.includes(values[field.key])) {
      throw new Error(`Invalid selection for ${field.label}.`);
    }
    options[field.key] = values[field.key];
  }
  if (game === 'cash-hunt' && Number(options.tile) > Number(options.size) ** 2) throw new Error('Pick a tile on this wall.');
  return options;
}

export const ORIGINAL_PROOF_VERSION = 1;
export const ORIGINAL_PROOF_BLOCKS = 8;
export const originalProofMessage = (game: NewOriginalId, clientSeed: string, nonce: number, block: number) =>
  `${clientSeed}:${nonce}:originals-v1:${game}:${block}`;

export function originalRandom(blocks: readonly Uint8Array[]) {
  let cursor = 0;
  const uint32 = () => {
    const block = blocks[Math.floor(cursor / 8)];
    if (block?.length !== 32) throw new Error('Originals random stream exhausted.');
    const value = new DataView(block.buffer, block.byteOffset, block.byteLength).getUint32((cursor % 8) * 4);
    cursor++;
    return value;
  };
  return (bound: number) => {
    const limit = Math.floor(2 ** 32 / bound) * bound;
    let value: number;
    do { value = uint32(); } while (value >= limit);
    return value % bound;
  };
}

export type OriginalMark = { label: string; state?: 'hit' | 'miss' | 'pick' };
export type OriginalOutcome = {
  summary: string;
  multiplier: number;
  marks: OriginalMark[];
  index?: number;
  path?: number[];
};

const down = (n: number) => Math.floor(n * 10000 + 1e-9) / 10000;
const format = (n: number) => `${Number(n.toFixed(4))}×`;
const layouts = ['easy', 'medium', 'hard', 'expert', 'master'];
const pressures = [24, 20, 16, 12];
const dartRadii = [[14, 35, 65, 100], [10, 28, 58, 100], [8, 22, 50, 100], [5, 16, 40, 100]];
const dartWeights = [[5, 2, 1.1, .5], [16, 3.5, 1.2, .25], [50, 6, 1, .1], [250, 12, .8, 0]];
const packWeights = [[62, 26, 9, 2.5, .5], [68, 21, 8, 2.5, .5], [74, 16, 7, 2.5, .5], [80, 12, 5, 2.6, .4]];
const packValues = [[.4, 1.3, 3, 8, 25], [.25, 1.4, 4, 15, 60], [.1, 1.6, 6, 25, 150], [.05, 1.5, 8, 40, 1000]];
const rarities = ['Common', 'Uncommon', 'Rare', 'Epic', 'Mythic'];

function weightedPayout(values: readonly number[], probability: readonly number[], rtp: number) {
  const mean = values.reduce((sum, value, i) => sum + value * probability[i], 0);
  return values.map((value) => down(value * rtp / mean));
}

export function originalPaytable(game: NewOriginalId, o: OriginalOptions, houseEdge: number) {
  const rtp = 1 - houseEdge / 100;
  const level = layouts.indexOf(String(o.difficulty));
  const count = Number(o.steps);
  const binary = (p: number) => [0, down(rtp / p)];
  const uniform = (values: number[]) => weightedPayout(values, values.map(() => 1 / values.length), rtp);
  switch (game) {
    case 'plinko': {
      const rows = Number(o.rows) as 8 | 12 | 16;
      return weightedPayout(
        calcPlinkoMultipliers(rows, o.risk as 'low' | 'medium' | 'high', 1),
        numbers(0, rows).map((i) => binomial(rows, i) / 2 ** rows),
        rtp,
      );
    }
    case 'wheel': return uniform(calcWheelSegments(Number(o.segments) as 10 | 20 | 30, o.risk as 'low' | 'medium' | 'high', 1).map(({ multiplier }) => multiplier));
    case 'hilo': {
      const rank = cardRanks.indexOf(String(o.rank));
      const winners = o.call === 'higher' ? 12 - rank : rank;
      if (!winners) throw new Error('Choose a prediction that can win for this rank.');
      return [0, 1, down((rtp * 13 - 1) / winners)];
    }
    case 'chicken': return binary(([.85, .72, .56][level]) ** count);
    case 'flappy': return binary((o.pace === 'turbo' ? .68 : .78) ** count);
    case 'lines': return binary((Number(o.chance) / 100) ** count);
    case 'blitz': return binary(.55 ** count);
    case 'slice': return binary(([.8, .65, .45][level]) ** count);
    case 'packs': {
      const tier = ['bronze', 'standard', 'gold', 'apex'].indexOf(String(o.tier));
      return weightedPayout(packValues[tier], packWeights[tier].map((p) => p / 100), rtp);
    }
    case 'snakes': {
      const traps = level + 1;
      return binary(1 - traps * (traps + 1) / 72);
    }
    case 'marble-race': return binary(1 / marbles.length);
    case 'moles': return binary((9 - Number(o.holes)) / 9);
    case 'cash-hunt': {
      const count = Number(o.size) ** 2;
      return uniform(numbers(0, count - 1).map((i) => i / count < .45 ? .2 : i / count < .72 ? .8 : i / count < .9 ? 1.8 : i / count < .96 ? 4 : 10));
    }
    case 'pump': return binary((pressures[level] - count) / pressures[level]);
    case 'russian-roulette': return binary((6 - Number(o.traps)) / 6);
    case 'darts': {
      const radii = dartRadii[level];
      return weightedPayout(dartWeights[level], radii.map((r, i) => (r ** 2 - (radii[i - 1] ?? 0) ** 2) / 10000), rtp);
    }
    case 'dragon-slayer': return binary([.78, .5, .2][['safe', 'balanced', 'critical'].indexOf(String(o.stance))]);
    case 'rock-paper-scissors': return [0, 1, down(3 * rtp - 1)];
    case 'trenball': {
      const probability = o.bucket === 'red' ? 1 - rtp / 2 : o.bucket === 'green' ? rtp / 2 : rtp / 10;
      return binary(probability);
    }
    case 'dragon-tiger': return o.side === 'tie' ? binary(1 / 13) : [0, .5, down((13 * rtp - .5) / 6)];
  }
}

export function evaluateOriginalRound(
  game: NewOriginalId,
  options: unknown,
  edge: number,
  next: (bound: number) => number,
): OriginalOutcome {
  const o = readOriginalOptions(game, options);
  const payout = originalPaytable(game, o, edge);
  const level = layouts.indexOf(String(o.difficulty));
  const count = Number(o.steps);
  const mark = (label: string, hit: boolean): OriginalMark => ({ label, state: hit ? 'hit' : 'miss' });
  const result = (summary: string, multiplier: number, marks: OriginalMark[], index?: number, path?: number[]) =>
    ({ summary, multiplier, marks, ...(index === undefined ? {} : { index }), ...(path === undefined ? {} : { path }) });
  const pick = (i: number) => payout[i];
  const checked = (hit: boolean) => pick(hit ? 1 : 0);
  const shuffled = <T,>(items: readonly T[]) => {
    const pool = [...items];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = next(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool;
  };
  const card = (index: number) => cardRanks[index % 13] + ['♠', '♥', '♦', '♣'][Math.floor(index / 13)];

  switch (game) {
    case 'plinko': {
      const path = Array.from({ length: Number(o.rows) }, () => next(2));
      const index = path.reduce((sum, bit) => sum + bit, 0);
      return result(`Pocket ${index + 1}: ${format(pick(index))}`, pick(index), payout.map((n, i) => ({
        label: format(n), state: i === index ? 'pick' : undefined,
      })), index, path);
    }
    case 'wheel': {
      const index = next(payout.length);
      return result(`Segment ${index + 1}: ${format(pick(index))}`, pick(index),
        payout.map((n, i) => ({ label: format(n), state: i === index ? 'pick' : undefined })), index);
    }
    case 'hilo': {
      const reference = cardRanks.indexOf(String(o.rank));
      const drawn = next(52);
      const compare = drawn % 13 - reference;
      const index = compare === 0 ? 1 : (o.call === 'higher' ? compare > 0 : compare < 0) ? 2 : 0;
      return result(`${o.rank} → ${card(drawn)} · ${index === 1 ? 'Tie' : compare > 0 ? 'Higher' : 'Lower'}`,
        pick(index), [{ label: String(o.rank) }, { label: card(drawn), state: 'pick' }]);
    }
    case 'chicken':
    case 'flappy':
    case 'lines':
    case 'blitz':
    case 'slice': {
      const chance = game === 'chicken' ? [85, 72, 56][level]
        : game === 'flappy' ? (o.pace === 'turbo' ? 68 : 78)
        : game === 'lines' ? Number(o.chance) : game === 'blitz' ? 55 : [80, 65, 45][level];
      const marks: OriginalMark[] = [];
      let successes = 0;
      for (let step = 0; step < count; step++) {
        const roll = next(game === 'lines' || game === 'blitz' ? 10000 : 100);
        const passed = roll < chance * (game === 'lines' || game === 'blitz' ? 100 : 1);
        if (passed) successes++;
        marks.push(mark(
          game === 'lines' || game === 'blitz' ? `${(roll / 100).toFixed(2)}` :
          passed ? (game === 'slice' ? 'Cut' : 'Clear') : (game === 'slice' ? 'Miss' : 'Blocked'),
          passed
        ));
        if (!passed && game !== 'lines' && game !== 'blitz') break;
      }
      return result(`${successes} of ${count} ${game === 'flappy' ? 'gates cleared' : game === 'blitz' ? 'successful rolls' : game === 'slice' ? 'targets cut' : 'lanes cleared'}`,
        checked(successes === count), marks);
    }
    case 'packs': {
      const weights = packWeights[['bronze', 'standard', 'gold', 'apex'].indexOf(String(o.tier))];
      const draw = next(1000);
      let cumulative = 0;
      const index = weights.findIndex((weight) => draw < (cumulative += Math.round(weight * 10)));
      return result(`${rarities[index]} drop`, pick(index), [{ label: rarities[index], state: 'pick' }]);
    }
    case 'snakes': {
      const a = next(6) + 1;
      const b = next(6) + 1;
      const index = a + b - 2;
      const hit = index > level;
      return result(`Rolled ${a} + ${b} · ${hit ? 'safe tile' : 'snake tile'}`, checked(hit),
        numbers(2, 12).map((n, i) => ({ label: i <= level ? 'Snake' : String(n), state: i === index ? 'pick' : i <= level ? 'miss' : undefined })), index);
    }
    case 'marble-race': {
      const order = shuffled(marbles);
      return result(`${order[0]} wins the race`, checked(order[0] === o.marble),
        order.map((name, i) => ({ label: name, state: i === 0 ? 'hit' : name === o.marble ? 'pick' : undefined })));
    }
    case 'moles': {
      const traps = shuffled(numbers(1, 9)).slice(0, Number(o.holes));
      const tile = Number(o.tile);
      const hit = !traps.includes(tile);
      return result(`Hole ${tile}: ${hit ? 'mole' : 'trap'}`, checked(hit),
        numbers(1, 9).map((n) => ({ label: traps.includes(n) ? 'Trap' : 'Mole', state: n === tile ? 'pick' : traps.includes(n) ? 'miss' : 'hit' })), tile - 1);
    }
    case 'cash-hunt': {
      const wall = shuffled(payout);
      const index = Number(o.tile) - 1;
      return result(`Tile ${index + 1}: ${format(wall[index])}`, wall[index], wall.map((n, i) => ({
        label: format(n), state: i === index ? 'pick' : undefined,
      })), index);
    }
    case 'pump': {
      const threshold = next(pressures[level]) + 1;
      const hit = threshold > count;
      const marks = numbers(1, Math.min(count, threshold)).map((n) => mark(`${n}`, n < threshold));
      return result(hit ? `Cashed out after ${count} pumps` : `Burst on pump ${threshold}`, checked(hit), marks);
    }
    case 'russian-roulette': {
      const index = next(6);
      const traps = Number(o.traps);
      return result(`Slot ${index + 1} · ${index >= traps ? 'safe' : 'trap'}`, checked(index >= traps),
        numbers(0, 5).map((i) => ({ label: i < traps ? 'Trap' : 'Safe', state: i === index ? 'pick' : i < traps ? 'miss' : 'hit' })), index);
    }
    case 'darts': {
      const distance = next(10000);
      const angle = next(360);
      const index = dartRadii[level].findIndex((radius) => distance < radius ** 2);
      return result(`Ring ${index + 1} · ${format(pick(index))}`, pick(index), [], index, [distance, angle, ...dartRadii[level]]);
    }
    case 'dragon-slayer': {
      const chance = [78, 50, 20][['safe', 'balanced', 'critical'].indexOf(String(o.stance))];
      const hit = next(100) < chance;
      return result(hit ? 'Shield broken' : 'Shield held', checked(hit), [mark(hit ? 'Treasure' : 'Shield', hit)]);
    }
    case 'rock-paper-scissors': {
      const house = next(3);
      const player = throws.indexOf(String(o.throw));
      const index = house === player ? 1 : (player - house + 3) % 3 === 1 ? 2 : 0;
      return result(`${throws[player]} vs ${throws[house]}`, pick(index), [
        { label: `You: ${throws[player]}` }, { label: `House: ${throws[house]}`, state: 'pick' },
      ]);
    }
    case 'trenball': {
      const rtp = 1 - edge / 100;
      const point = Math.max(1, Math.floor(100 * rtp / ((next(1000000000) + 1) / 1000000000)) / 100);
      const label = point >= 10 ? 'moon' : point >= 2 ? 'green' : 'red';
      const hit = o.bucket === label || (o.bucket === 'green' && label === 'moon');
      return result(`Crashed at ${format(point)} · ${label}`, checked(hit), ['red', 'green', 'moon'].map((band) => ({
        label: band, state: band === label ? 'pick' : undefined,
      })));
    }
    case 'dragon-tiger': {
      const dragon = next(52);
      const tiger = next(52);
      const compare = dragon % 13 - tiger % 13;
      const winner = compare === 0 ? 'tie' : compare > 0 ? 'dragon' : 'tiger';
      const index = o.side === 'tie' ? Number(winner === 'tie') : winner === o.side ? 2 : winner === 'tie' ? 1 : 0;
      return result(`Dragon ${card(dragon)} · Tiger ${card(tiger)} · ${winner}`, pick(index), [
        { label: `Dragon ${card(dragon)}`, state: winner === 'dragon' ? 'pick' : undefined },
        { label: `Tiger ${card(tiger)}`, state: winner === 'tiger' ? 'pick' : undefined },
      ]);
    }
  }
}
