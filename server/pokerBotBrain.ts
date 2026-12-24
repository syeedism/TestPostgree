// Decision making for house poker bots. Pure functions: the input holds only what a human in that
// seat could see (own two cards, the board, bets, stacks). Opponents' cards and the deck never
// reach this file.
import crypto from 'node:crypto';
import { evaluateBestPokerHand } from './pokerHandEvaluator.ts';
import type { PokerActionType, PokerCard, PokerRank, PokerSuit } from './types.ts';

export interface BotStyle {
  /** Higher plays fewer starting hands. */
  tight: number;
  /** 0..1, how often a strong hand is raised instead of called. */
  aggression: number;
  /** 0..1, how often a weak hand is bet as a bluff. */
  bluff: number;
}

export interface BotView {
  hole: PokerCard[];
  board: PokerCard[];
  pot: number;
  stack: number;
  currentBet: number;
  highestBet: number;
  minRaiseTo: number;
  bigBlind: number;
  /** Players still in the hand, not counting the bot. */
  opponents: number;
  /** 0 = first to act after the dealer, 1 = the dealer button. */
  position: number;
  allInOrFold: boolean;
}

export interface BotDecision {
  action: PokerActionType;
  raiseTo?: number;
}

export type Rand = () => number;
const secureRand: Rand = () => crypto.randomInt(0, 1_000_000) / 1_000_000;

/** Chen formula: a standard score for the two starting cards (about -1 to 20). */
export function chenScore(hole: PokerCard[]): number {
  const [a, b] = [...hole].sort((x, y) => y.rank - x.rank);
  const base = a.rank === 14 ? 10 : a.rank === 13 ? 8 : a.rank === 12 ? 7 : a.rank === 11 ? 6 : a.rank / 2;
  if (a.rank === b.rank) return Math.max(5, base * 2);
  let score = base;
  if (a.suit === b.suit) score += 2;
  const gap = a.rank - b.rank - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && a.rank < 12) score += 1;
  return Math.ceil(score);
}

/** Share of the pot the hand expects to win against random hands, by simulation. */
export function estimateEquity(
  hole: PokerCard[],
  board: PokerCard[],
  opponents: number,
  iterations: number,
  rand: Rand = secureRand
): number {
  const used = new Set([...hole, ...board].map((c) => `${c.rank}${c.suit}`));
  const deck: PokerCard[] = [];
  for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as PokerSuit[]) {
    for (let rank = 2; rank <= 14; rank++) {
      if (!used.has(`${rank}${suit}`)) deck.push({ rank: rank as PokerRank, suit });
    }
  }
  const villains = Math.max(1, Math.min(opponents, 8));
  const need = 5 - board.length + villains * 2;
  let total = 0;
  for (let i = 0; i < iterations; i++) {
    for (let j = 0; j < need; j++) {
      const k = j + Math.floor(rand() * (deck.length - j));
      const t = deck[j];
      deck[j] = deck[k];
      deck[k] = t;
    }
    let next = 0;
    const full = [...board];
    while (full.length < 5) full.push(deck[next++]);
    const mine = evaluateBestPokerHand([...hole, ...full]).score;
    let best = 0;
    let tied = 0;
    for (let v = 0; v < villains; v++) {
      const score = evaluateBestPokerHand([deck[next++], deck[next++], ...full]).score;
      if (score > best) {
        best = score;
        tied = 1;
      } else if (score === best) tied++;
    }
    if (mine > best) total += 1;
    else if (mine === best) total += 1 / (tied + 1);
  }
  return total / iterations;
}

export function decideBotAction(view: BotView, style: BotStyle, rand: Rand = secureRand): BotDecision {
  const toCall = Math.max(0, view.highestBet - view.currentBet);
  const passive: BotDecision = toCall > 0 ? { action: 'fold' } : { action: 'check' };
  const call: BotDecision = toCall > 0 ? { action: 'call' } : { action: 'check' };
  const allIn: BotDecision = { action: 'all_in' };
  const maxBet = view.currentBet + view.stack;
  const bb = view.bigBlind || 1;

  const raise = (target: number): BotDecision => {
    if (maxBet <= view.highestBet) return call;
    const to = Math.round(Math.max(target, view.minRaiseTo) * 100) / 100;
    // Putting most of the stack in anyway: just move all-in.
    if (to >= maxBet * 0.75) return allIn;
    return { action: view.highestBet > 0 ? 'raise' : 'bet', raiseTo: to };
  };

  const preflop = view.board.length === 0;
  const hand = chenScore(view.hole);
  // Late position can open lighter; a looser style shifts every threshold down.
  const edge = hand + view.position * 2 - style.tight + (rand() - 0.5);

  if (view.allInOrFold) {
    if (preflop) return edge >= 8 || (rand() < style.bluff * 0.1) ? allIn : passive;
    return estimateEquity(view.hole, view.board, view.opponents, 250, rand) >= 0.6 ? allIn : passive;
  }

  if (preflop) {
    const raisedBy = view.highestBet / bb;
    // Short stack: push or fold.
    if (view.stack <= bb * 12) return edge >= (raisedBy > 1 ? 9 : 7) ? allIn : passive;
    if (raisedBy <= 1) {
      if (edge >= 8 && rand() < 0.5 + style.aggression / 2) return raise(bb * (2.3 + rand() * 0.8));
      if (edge >= 5 || toCall <= 0) return call;
      return rand() < style.bluff * 0.25 && view.position > 0.6 ? raise(bb * 2.5) : passive;
    }
    if (hand >= 14 || (hand >= 12 && rand() < style.aggression)) return raise(view.highestBet * 3);
    const need = 7 + Math.min(6, raisedBy / 3) + (toCall > view.stack * 0.3 ? 2 : 0);
    return edge >= need ? call : passive;
  }

  const equity = estimateEquity(view.hole, view.board, view.opponents, view.opponents > 3 ? 220 : 450, rand);
  const potOdds = toCall > 0 ? toCall / (view.pot + toCall) : 0;
  // A bet usually means a better than random hand, more so when it is large.
  const pressure = toCall > 0 ? Math.min(1, toCall / Math.max(view.pot - toCall, bb)) : 0;
  const real = equity - pressure * 0.12;
  const fair = 1 / (view.opponents + 1);
  const strong = Math.min(0.85, fair + 0.3);
  const sized = view.highestBet + (view.pot + toCall) * (0.5 + rand() * 0.3);

  if (real >= strong) return rand() < 0.55 + style.aggression * 0.4 ? raise(sized) : call;
  if (toCall <= 0) {
    if (real >= fair + 0.12 && rand() < style.aggression) return raise(sized);
    if (view.opponents <= 2 && view.position > 0.5 && rand() < style.bluff) return raise(sized);
    return { action: 'check' };
  }
  return real >= potOdds + 0.03 ? call : passive;
}
