import { calcWheelSegments, roundTo, type RiskLevel } from '../utils/payoutMath';

/** Rescale a payout table so its exact expected return equals 1 - edge. */
export function rtpScale(values: number[], probs: number[], edge: number): number {
  const ev = values.reduce((acc, v, i) => acc + v * probs[i], 0);
  return ev > 0 ? (1 - edge / 100) / ev : 0;
}

/** The Wheel segments the server pays out (kit table rescaled to the house edge). Shared with the client for display. */
export function calibratedWheelSegments(segments: 10 | 20 | 30, risk: RiskLevel, edge: number) {
  const raw = calcWheelSegments(segments, risk, 0);
  const k = rtpScale(raw.map((r) => r.multiplier), raw.map(() => 1 / segments), edge);
  return raw.map((r) => ({ multiplier: roundTo(r.multiplier * k, 2), tone: r.tone }));
}
