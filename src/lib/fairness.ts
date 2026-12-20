import type { GameType, LegacyGameType } from '../types';

function bufToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256HexClient(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bufToHex(digest);
}

async function hmacSha256Bytes(serverSeed: string, message: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(serverSeed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return new Uint8Array(sig);
}

function readUInt32BE(bytes: Uint8Array, offset = 0): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    (bytes[offset + 3] >>> 0)
  );
}

async function fairShuffleClient<T>(
  items: T[],
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  domain = ''
): Promise<T[]> {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const msg = domain ? `${clientSeed}:${nonce}:${domain}:${i}` : `${clientSeed}:${nonce}:${i}`;
    const bytes = await hmacSha256Bytes(serverSeed, msg);
    const r = readUInt32BE(bytes, 0);
    const j = r % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export async function verifyBetInBrowser(params: {
  game: GameType | LegacyGameType;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  minesCount?: number;
  houseEdge?: number;
}) {
  const computedHash = await sha256HexClient(params.serverSeed);
  const hashMatches = computedHash.toLowerCase() === params.serverSeedHash.toLowerCase();

  let computedOutcome = '';

  if (params.game === 'dice') {
    const bytes = await hmacSha256Bytes(
      params.serverSeed,
      `${params.clientSeed}:${params.nonce}:0`
    );
    const floatVal = readUInt32BE(bytes, 0) / 0x100000000;
    const roll = Math.floor(floatVal * 10000) / 100;
    computedOutcome = `Dice Roll: ${roll.toFixed(2)}`;
  } else if (params.game === 'originals_dice') {
    const bytes = await hmacSha256Bytes(
      params.serverSeed,
      `${params.clientSeed}:${params.nonce}:0`
    );
    const floatVal = readUInt32BE(bytes, 0) / 0x100000000;
    const roll = Math.round(Math.floor(floatVal * 10001)) / 100;
    computedOutcome = `Dice Roll: ${roll.toFixed(2)}`;
  } else if (params.game === 'mines') {
    const count = params.minesCount ?? 3;
    const indices = Array.from({ length: 25 }, (_, i) => i);
    const shuffled = await fairShuffleClient(
      indices,
      params.serverSeed,
      params.clientSeed,
      params.nonce,
      'mines'
    );
    const mines = shuffled.slice(0, count).sort((a, b) => a - b);
    computedOutcome = `Mine tiles (0-indexed): [${mines.join(', ')}]`;
  } else if (params.game === 'ludo') {
    const rollCount = Math.min(20, Math.max(1, Math.floor(params.nonce) || 6));
    const rolls: number[] = [];
    for (let idx = 0; idx < rollCount; idx++) {
      const bytes = await hmacSha256Bytes(
        params.serverSeed,
        `${params.clientSeed}:${idx}:ludo`
      );
      const floatVal = readUInt32BE(bytes, 0) / 0x100000000;
      rolls.push(Math.min(6, Math.max(1, Math.floor(floatVal * 6) + 1)));
    }
    computedOutcome = `Ludo Dice Sequence (first ${rolls.length} rolls): [${rolls.join(', ')}]`;
  } else {
    const bytes = await hmacSha256Bytes(params.serverSeed, `${params.clientSeed}:${params.nonce}:0`);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    computedOutcome = `Round digest HMAC-SHA256(serverSeed, "${params.clientSeed}:${params.nonce}:0") = ${hex} — the game turns these bytes into its outcome (see the bet summary).`;
  }

  return {
    hashMatches,
    computedHash,
    computedOutcome,
  };
}
