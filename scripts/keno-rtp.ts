import { playKenoRound, kenoScale, type KenoBoardSize, type KenoMode } from '../src/games/studio/kenoEngine.ts';
const N = 400000;
for (const [b, p, m] of [[40, 6, 'standard'], [70, 3, 'standard'], [20, 10, 'standard'], [40, 6, 'bonus'], [30, 4, 'bonus'], [70, 10, 'bonus']] as [KenoBoardSize, number, KenoMode][]) {
  const picks = Array.from({ length: p }, (_, i) => i + 1);
  const sc = kenoScale(b, p, m, 6); let sum = 0;
  for (let i = 0; i < N; i++) sum += playKenoRound({ boardSize: b, picks, bet: 1, mode: m }).multiplier * sc;
  console.log(b, p, m, 'RTP', (sum / N).toFixed(4));
}
