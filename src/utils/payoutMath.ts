export type DiceMode = 'over' | 'under';
export type RiskLevel = 'low' | 'medium' | 'high';

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function roundTo(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

/** Dice win chance (%) for a target in [2, 98]. */
export function calcDiceWinChance(target: number, mode: DiceMode): number {
  const t = clamp(target, 2, 98);
  return roundTo(mode === 'over' ? 100 - t : t, 2);
}

/** Dice multiplier given winChance (%) and houseEdge (%). */
export function calcDiceMultiplier(winChance: number, houseEdge = 1): number {
  const wc = clamp(winChance, 0.01, 99.99);
  const edge = clamp(houseEdge, 0, 10);
  const raw = (100 - edge) / wc;
  return roundTo(raw, 4);
}

/** Limbo win chance (%) for a target multiplier and houseEdge (%). */
export function calcLimboWinChance(targetMultiplier: number, houseEdge = 1): number {
  const mult = Math.max(1.01, targetMultiplier);
  const edge = clamp(houseEdge, 0, 10);
  return roundTo((100 - edge) / mult, 4);
}

/** Exact combinatoric Mines multiplier after revealing `revealedSafe` safe tiles. */
export function calcMinesMultiplier(
  minesCount: number,
  revealedSafe: number,
  houseEdge = 1,
  totalTiles = 25
): number {
  const m = clamp(Math.floor(minesCount), 1, totalTiles - 1);
  const safeTotal = totalTiles - m;
  const k = clamp(Math.floor(revealedSafe), 0, safeTotal);
  if (k === 0) return 1.0;

  let prob = 1;
  for (let i = 0; i < k; i++) {
    prob *= (safeTotal - i) / (totalTiles - i);
  }
  const edgeFactor = 1 - clamp(houseEdge, 0, 10) / 100;
  return roundTo(edgeFactor / prob, 4);
}

/** Binomial coefficient C(n, k). */
export function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let result = 1;
  const limit = Math.min(k, n - k);
  for (let i = 1; i <= limit; i++) {
    result = (result * (n - limit + i)) / i;
  }
  return result;
}

const PLINKO_BASE_TABLES: Record<8 | 12 | 16, Record<RiskLevel, number[]>> = {
  8: {
    low: [5.6, 2.1, 1.1, 1.0, 0.5, 1.0, 1.1, 2.1, 5.6],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
  },
  12: {
    low: [10, 3, 1.6, 1.4, 1.1, 1.0, 0.5, 1.0, 1.1, 1.4, 1.6, 3, 10],
    medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
  },
  16: {
    low: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1.0, 0.5, 1.0, 1.1, 1.2, 1.4, 1.4, 2, 9, 16],
    medium: [110, 41, 10, 5, 3, 1.5, 1.0, 0.5, 0.3, 0.5, 1.0, 1.5, 3, 5, 10, 41, 110],
    high: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000],
  },
};

/** Calibrate Plinko pocket multipliers to the requested houseEdge (%) using exact binomial EV. */
export function calcPlinkoMultipliers(
  rows: 8 | 12 | 16,
  risk: RiskLevel,
  houseEdge = 1
): number[] {
  const base = PLINKO_BASE_TABLES[rows][risk];
  const totalPaths = 2 ** rows;
  let baseEv = 0;
  for (let i = 0; i <= rows; i++) {
    baseEv += (binomial(rows, i) / totalPaths) * base[i];
  }
  const targetEv = 1 - clamp(houseEdge, 0, 10) / 100;
  const scale = targetEv / baseEv;
  return base.map((m) => roundTo(m * scale, 2));
}

export function calcPlinkoExpectedRtp(rows: 8 | 12 | 16, multipliers: number[]): number {
  const totalPaths = 2 ** rows;
  let ev = 0;
  for (let i = 0; i <= rows; i++) {
    ev += (binomial(rows, i) / totalPaths) * (multipliers[i] ?? 0);
  }
  return roundTo(ev * 100, 2);
}

export interface WheelSegment {
  multiplier: number;
  tone: 'neutral' | 'amber' | 'orange' | 'crimson' | 'loss';
}

export function calcWheelSegments(
  segments: 10 | 20 | 30,
  risk: RiskLevel,
  houseEdge = 1
): WheelSegment[] {
  const edgeFactor = (100 - clamp(houseEdge, 0, 10)) / 99;
  const result: WheelSegment[] = [];

  for (let i = 0; i < segments; i++) {
    let mult = 0;
    let tone: WheelSegment['tone'] = 'loss';

    if (risk === 'low') {
      if (i % 5 === 0) {
        mult = 1.5;
        tone = 'amber';
      } else if (i % 5 === 2) {
        mult = 0;
        tone = 'loss';
      } else {
        mult = 1.2;
        tone = 'neutral';
      }
    } else if (risk === 'medium') {
      if (i % 10 === 0) {
        mult = segments === 30 ? 4.0 : 3.0;
        tone = 'orange';
      } else if (i % 2 === 0) {
        mult = 0;
        tone = 'loss';
      } else if (i % 3 === 0) {
        mult = 2.0;
        tone = 'amber';
      } else {
        mult = 1.5;
        tone = 'neutral';
      }
    } else {
      if (i === 0) {
        mult = segments === 10 ? 9.9 : segments === 20 ? 19.8 : 29.7;
        tone = 'crimson';
      } else {
        mult = 0;
        tone = 'loss';
      }
    }

    result.push({
      multiplier: mult === 0 ? 0 : roundTo(mult * edgeFactor, 2),
      tone,
    });
  }
  return result;
}

/** Deterministic fast hash (FNV-1a 64-bit style mixed into [0,1)) for unit-testable sync derivation. */
export function deterministicHexDigest(input: string): string {
  const chunks: string[] = [];
  for (let round = 0; round < 8; round++) {
    let h = 0x811c9dc5 ^ (round * 0x9e3779b9);
    const seed = `${round}:${input}`;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    chunks.push((h >>> 0).toString(16).padStart(8, '0'));
  }
  return chunks.join('');
}

/** Real Web Crypto HMAC-SHA256 digest when running in modern browsers, with deterministic fallback. */
export async function hmacSha256Hex(key: string, message: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.importKey === 'function') {
    const enc = new TextEncoder();
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      enc.encode(key),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
    return Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return deterministicHexDigest(`${key}:${message}`);
}

export function hexToNormalizedFloat(hex: string, byteOffset = 0): number {
  const start = (byteOffset * 2) % Math.max(2, hex.length - 8);
  const b0 = parseInt(hex.slice(start, start + 2), 16) || 0;
  const b1 = parseInt(hex.slice(start + 2, start + 4), 16) || 0;
  const b2 = parseInt(hex.slice(start + 4, start + 6), 16) || 0;
  const b3 = parseInt(hex.slice(start + 6, start + 8), 16) || 0;
  return b0 / 256 + b1 / 65536 + b2 / 16777216 + b3 / 4294967296;
}

export function deriveDiceRoll(hex: string): number {
  const f = hexToNormalizedFloat(hex, 0);
  return roundTo(Math.floor(f * 10001) / 100, 2);
}

export function deriveLimboResult(hex: string, houseEdge = 1): number {
  const f = hexToNormalizedFloat(hex, 0);
  const edge = clamp(houseEdge, 0, 10) / 100;
  const raw = (1 - edge) / Math.max(f, 0.000001);
  return Math.min(1000000, Math.max(1.0, roundTo(Math.floor(raw * 100) / 100, 2)));
}

export function deriveCrashPoint(hex: string, houseEdge = 1): number {
  const f = hexToNormalizedFloat(hex, 0);
  const edge = clamp(houseEdge, 0, 10) / 100;
  if (f < edge) return 1.0;
  const raw = (1 - edge) / Math.max(1 - f, 0.000001);
  return Math.min(1000000, Math.max(1.0, roundTo(Math.floor(raw * 100) / 100, 2)));
}

export function deriveMinesBoard(hex: string, minesCount: number, totalTiles = 25): number[] {
  const m = clamp(Math.floor(minesCount), 1, totalTiles - 1);
  const indices = Array.from({ length: totalTiles }, (_, i) => i);
  const result: number[] = [];
  for (let i = 0; i < m; i++) {
    const f = hexToNormalizedFloat(hex, i * 4);
    const pickIdx = Math.floor(f * indices.length);
    result.push(indices.splice(pickIdx, 1)[0]);
  }
  return result.sort((a, b) => a - b);
}

export function derivePlinkoPath(hex: string, rows: 8 | 12 | 16): number[] {
  const dirs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const f = hexToNormalizedFloat(hex, r % 8);
    const bit = Math.floor(f * 2 ** ((r % 4) + 1)) % 2;
    dirs.push(bit === 1 ? 1 : 0);
  }
  return dirs;
}

export function deriveWheelIndex(hex: string, segments: number): number {
  const f = hexToNormalizedFloat(hex, 0);
  return Math.min(segments - 1, Math.floor(f * segments));
}

/** WCAG 2.1 luminance & contrast ratio helpers for the Theme Studio. */
function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function calcContrastRatio(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 1;
  const la = relLuminance(a);
  const lb = relLuminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return roundTo((light + 0.05) / (dark + 0.05), 2);
}

export function wcagRating(ratio: number): 'AAA' | 'AA' | 'AA Large' | 'Low' {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA Large';
  return 'Low';
}
