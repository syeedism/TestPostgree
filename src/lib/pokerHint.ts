// Hand hint from the player's own two cards and the shared board only. No opponent data is used.
import { evaluateBestPokerHand } from '../../server/pokerHandEvaluator.ts';
import type { PokerCard } from '../types';

export interface PokerHint { title: string; tip: string; strength: number } // strength 1 (weak) to 5 (very strong)

export function pokerHint(hole: PokerCard[], board: PokerCard[]): PokerHint | null {
  if (hole.length < 2) return null;
  const [a, b] = [...hole].sort((x, y) => y.rank - x.rank);
  if (board.length < 3) {
    const pair = a.rank === b.rank, suited = a.suit === b.suit, close = a.rank - b.rank === 1;
    if (pair && a.rank >= 11) return { title: 'Premium pair', tip: 'Very strong start. Raising is usual.', strength: 5 };
    if (a.rank === 14 && b.rank >= 12) return { title: 'Big ace', tip: 'Strong start. Good for raising.', strength: 4 };
    if (pair) return { title: 'Pocket pair', tip: 'Can grow into three of a kind.', strength: a.rank >= 8 ? 4 : 3 };
    if (b.rank >= 10) return { title: 'High cards', tip: 'Playable. Be careful against big raises.', strength: 3 };
    if (suited && close) return { title: 'Suited connectors', tip: 'Good drawing hand if calling is cheap.', strength: 3 };
    if (suited || a.rank === 14) return { title: 'Speculative hand', tip: 'Only worth a cheap look.', strength: 2 };
    return { title: 'Weak start', tip: 'Folding is usually sensible.', strength: 1 };
  }
  const cards = [...hole, ...board];
  const made = evaluateBestPokerHand(cards);
  // A hand that the board makes by itself is shared by everyone.
  if (board.length === 5 && evaluateBestPokerHand(board).score === made.score)
    return { title: `${made.categoryName} on board`, tip: 'Everyone shares this. Your cards do not improve it.', strength: 1 };

  const boardOnly = board.length >= 5 ? evaluateBestPokerHand(board).category
    : new Set(board.map((c) => c.rank)).size < board.length ? 1 : 0;
  const draws: string[] = [];
  if (board.length < 5 && made.category < 4) {
    if (hole.some((h) => cards.filter((c) => c.suit === h.suit).length === 4)) draws.push('flush draw');
    const ranks = new Set<number>(cards.map((c) => c.rank));
    if (ranks.has(14)) ranks.add(1);
    for (let low = 1; low <= 10; low++) {
      const run = [0, 1, 2, 3, 4].map((i) => low + i);
      if (run.filter((r) => ranks.has(r)).length === 4 && hole.some((h) => run.includes(h.rank))) { draws.push('straight draw'); break; }
    }
  }
  const onBoard = made.category > 0 && made.category <= boardOnly;
  let strength = onBoard ? 2 : [1, 2, 3, 4, 4, 5, 5, 5, 5][made.category];
  if (draws.length) strength = Math.max(strength, 3);
  const tip = draws.length ? `You have a ${draws.join(' and ')}. Weigh the price of calling.`
    : strength >= 4 ? 'Strong hand. Betting for value is usual.'
    : strength === 3 ? 'Decent, but stronger hands are possible.'
    : strength === 2 ? 'Modest hand. Keep the pot small.'
    : 'Nothing made yet. Checking or folding is usual.';
  return { title: made.categoryName, tip, strength };
}
