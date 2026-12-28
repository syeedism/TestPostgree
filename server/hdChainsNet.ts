/**
 * Network side of the Solana and Tron personal addresses: key derivation, reading incoming
 * transfers, and sweeps. Secrets come from process.env only and never leave this module.
 */
import {
  AUTO_COINS,
  SOLANA_MINTS,
  SUN_PER_TRX,
  solanaPathForUser,
  tronAddressFromEvm,
  tronPathForUser,
  userIndexes,
  type AutoCoin,
  type Incoming,
} from './hdChainsCore.ts';
import { tronAddressToHex } from './chainAddress.ts';

type Ethers = typeof import('ethers');
type SolWeb3 = typeof import('@solana/web3.js');
type SplToken = typeof import('@solana/spl-token');

let ethersMod: Ethers | null = null;
let solMod: SolWeb3 | null = null;
let splMod: SplToken | null = null;
const loadEthers = async () => (ethersMod ??= await import('ethers'));
const loadSol = async () => (solMod ??= await import('@solana/web3.js'));
const loadSpl = async () => (splMod ??= await import('@solana/spl-token'));

function mnemonic(): string {
  return (process.env.HD_WALLET_MNEMONIC || '').trim().replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------- derivation

let tronRoot: unknown = null;
let solSeedHex: string | null = null;

async function tronNodeAt(a: number, b: number) {
  const ethers = await loadEthers();
  if (!tronRoot) tronRoot = ethers.HDNodeWallet.fromPhrase(mnemonic(), undefined, "m/44'/195'/0'");
  return (tronRoot as InstanceType<typeof ethers.HDNodeWallet>).deriveChild(a).deriveChild(b);
}
async function tronNode(userId: string) {
  const { a, b } = userIndexes(userId);
  return tronNodeAt(a, b);
}

async function solKeypairAt(path: string) {
  const ethers = await loadEthers();
  const sol = await loadSol();
  const { derivePath } = await import('ed25519-hd-key');
  if (!solSeedHex) solSeedHex = ethers.Mnemonic.fromPhrase(mnemonic()).computeSeed().replace(/^0x/, '');
  const { key } = derivePath(path, solSeedHex);
  return sol.Keypair.fromSeed(Uint8Array.from(key));
}
async function solKeypair(userId: string) {
  return solKeypairAt(solanaPathForUser(userId));
}

/** For tests: the address at index a/b (Tron m/44'/195'/0'/a/b, Solana m/44'/501'/a'/b'). */
export async function addressAt(chain: 'SOL' | 'TRC20', a: number, b: number): Promise<string> {
  if (chain === 'SOL') return (await solKeypairAt(`m/44'/501'/${a}'/${b}'`)).publicKey.toBase58();
  return tronAddressFromEvm((await tronNodeAt(a, b)).address);
}

/** For tests: forget cached keys so a different seed phrase can be used. */
export function resetDerivationCache(): void {
  tronRoot = null;
  solSeedHex = null;
  addressCache.clear();
  parsedCache.clear();
}

const addressCache = new Map<string, string>();

/** The player's personal deposit address on that chain (derived, never stored). */
export async function addressFor(chain: 'SOL' | 'TRC20', userId: string): Promise<string> {
  const k = `${chain}:${userId}`;
  const hit = addressCache.get(k);
  if (hit) return hit;
  const addr =
    chain === 'SOL' ? (await solKeypair(userId)).publicKey.toBase58() : tronAddressFromEvm((await tronNode(userId)).address);
  if (addressCache.size > 20_000) addressCache.clear();
  addressCache.set(k, addr);
  return addr;
}

export const derivationPaths = { tron: tronPathForUser, solana: solanaPathForUser };

// ---------------------------------------------------------------- Solana

function solanaRpcUrls(): string[] {
  const list = (process.env.SOLANA_RPC_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^https:\/\//.test(s));
  return list.length ? list : ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];
}

async function withSolana<T>(fn: (c: InstanceType<SolWeb3['Connection']>) => Promise<T>): Promise<T> {
  const sol = await loadSol();
  let last: unknown = null;
  for (const url of solanaRpcUrls()) {
    try {
      return await fn(new sol.Connection(url, 'finalized'));
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error('Solana RPC unavailable');
}

// Each finalized signature is read once: what it paid this address never changes, so the scan
// does not fetch the same transactions again every pass (public RPCs rate-limit that quickly).
const parsedCache = new Map<string, Incoming | null>();
function rememberParsed(key: string, value: Incoming | null) {
  if (parsedCache.size > 20_000) parsedCache.clear();
  parsedCache.set(key, value);
}

/** Recent finalized incoming SOL, USDT and USDC to one owner address. */
export async function solanaIncoming(owner: string): Promise<Incoming[]> {
  const sol = await loadSol();
  const spl = await loadSpl();
  const ownerKey = new sol.PublicKey(owner);
  const watch: Array<{ account: string; coin: AutoCoin }> = [{ account: owner, coin: 'SOL' }];
  for (const coin of ['USDT', 'USDC'] as const) {
    const ata = spl.getAssociatedTokenAddressSync(new sol.PublicKey(SOLANA_MINTS[coin]), ownerKey, true);
    watch.push({ account: ata.toBase58(), coin });
  }
  const out: Incoming[] = [];
  for (const w of watch) {
    const sigs = await withSolana((c) => c.getSignaturesForAddress(new sol.PublicKey(w.account), { limit: 15 }, 'finalized'));
    for (const s of sigs) {
      if (s.err) continue;
      const cacheKey = `${w.account}:${s.signature}`;
      if (parsedCache.has(cacheKey)) {
        const hit = parsedCache.get(cacheKey);
        if (hit) out.push(hit);
        continue;
      }
      const tx = await withSolana((c) =>
        c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'finalized' })
      );
      if (!tx) continue; // not served yet; try again next pass
      if (!tx.meta || tx.meta.err) {
        rememberParsed(cacheKey, null);
        continue;
      }
      let amount = 0;
      if (w.coin === 'SOL') {
        const idx = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.toBase58() === owner);
        if (idx < 0) {
          rememberParsed(cacheKey, null);
          continue;
        }
        amount = ((tx.meta.postBalances[idx] ?? 0) - (tx.meta.preBalances[idx] ?? 0)) / sol.LAMPORTS_PER_SOL;
      } else {
        const mint = SOLANA_MINTS[w.coin as 'USDT' | 'USDC'];
        const sum = (rows: typeof tx.meta.postTokenBalances) =>
          (rows || [])
            .filter((r) => r.owner === owner && r.mint === mint)
            .reduce((acc, r) => acc + BigInt(r.uiTokenAmount.amount || '0'), 0n);
        amount = Number(sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances)) / 1e6;
      }
      if (amount <= 0) {
        rememberParsed(cacheKey, null);
        continue;
      }
      const inc: Incoming = {
        key: w.coin === 'SOL' ? s.signature : `${s.signature}#${w.coin}`,
        txHash: s.signature,
        chain: 'SOL',
        coin: w.coin,
        address: owner,
        amount,
        timestampMs: (Number(s.blockTime ?? tx.blockTime) || 0) * 1000,
      };
      rememberParsed(cacheKey, inc);
      out.push(inc);
    }
  }
  return out;
}

export async function solanaBalances(owner: string): Promise<{ SOL: number; USDT: bigint; USDC: bigint }> {
  const sol = await loadSol();
  const spl = await loadSpl();
  const ownerKey = new sol.PublicKey(owner);
  const lamports = await withSolana((c) => c.getBalance(ownerKey, 'finalized'));
  const tokens: Record<'USDT' | 'USDC', bigint> = { USDT: 0n, USDC: 0n };
  for (const coin of ['USDT', 'USDC'] as const) {
    const ata = spl.getAssociatedTokenAddressSync(new sol.PublicKey(SOLANA_MINTS[coin]), ownerKey, true);
    try {
      const bal = await withSolana((c) => c.getTokenAccountBalance(ata, 'finalized'));
      tokens[coin] = BigInt(bal.value.amount);
    } catch {
      tokens[coin] = 0n; // no token account yet
    }
  }
  return { SOL: lamports, ...tokens };
}

/** Send `lamports` SOL from the player's address to `to`. The deposit address pays its own fee. */
export async function solanaSweepSol(userId: string, to: string, lamports: number): Promise<string> {
  const sol = await loadSol();
  const kp = await solKeypair(userId);
  const tx = new sol.Transaction().add(
    sol.SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new sol.PublicKey(to), lamports })
  );
  return withSolana((c) => sol.sendAndConfirmTransaction(c, tx, [kp], { commitment: 'confirmed' }));
}

/**
 * Send all USDT or USDC from the player's token account to the mother wallet's token account, then
 * close the player's token account. The gas wallet pays the fee and gets the account's rent back.
 */
export async function solanaSweepToken(
  userId: string,
  coin: 'USDT' | 'USDC',
  to: string,
  amountRaw: bigint,
  gasSecret: Uint8Array
): Promise<string> {
  const sol = await loadSol();
  const spl = await loadSpl();
  const owner = await solKeypair(userId);
  const gas = sol.Keypair.fromSecretKey(gasSecret);
  const mint = new sol.PublicKey(SOLANA_MINTS[coin]);
  const toOwner = new sol.PublicKey(to);
  const fromAta = spl.getAssociatedTokenAddressSync(mint, owner.publicKey, true);
  const toAta = spl.getAssociatedTokenAddressSync(mint, toOwner, true);
  const tx = new sol.Transaction().add(
    spl.createAssociatedTokenAccountIdempotentInstruction(gas.publicKey, toAta, toOwner, mint),
    spl.createTransferCheckedInstruction(fromAta, mint, toAta, owner.publicKey, amountRaw, 6),
    spl.createCloseAccountInstruction(fromAta, gas.publicKey, owner.publicKey)
  );
  tx.feePayer = gas.publicKey;
  return withSolana((c) => sol.sendAndConfirmTransaction(c, tx, [gas, owner], { commitment: 'confirmed' }));
}

// ---------------------------------------------------------------- Tron

function tronHeaders(): Record<string, string> {
  const key = (process.env.TRONGRID_API_KEY || '').trim();
  return key ? { 'TRON-PRO-API-KEY': key } : {};
}

async function tronGet(path: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://api.trongrid.io${path}`, { headers: tronHeaders(), signal: ctrl.signal });
    if (!res.ok) throw new Error(`TronGrid HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Recent confirmed incoming TRX to one address. */
export async function tronIncoming(address: string): Promise<Incoming[]> {
  const hex = tronAddressToHex(address);
  if (!hex || !AUTO_COINS.TRC20.includes('TRX')) return [];
  const json = (await tronGet(
    `/v1/accounts/${encodeURIComponent(address)}/transactions?only_to=true&only_confirmed=true&limit=30`
  )) as {
    data?: Array<{
      txID?: string;
      block_timestamp?: number;
      ret?: Array<{ contractRet?: string }>;
      raw_data?: { contract?: Array<{ type?: string; parameter?: { value?: { amount?: number; to_address?: string } } }> };
    }>;
  };
  const out: Incoming[] = [];
  for (const row of json.data || []) {
    if (!row.txID || row.ret?.[0]?.contractRet !== 'SUCCESS') continue;
    const c = row.raw_data?.contract?.[0];
    if (c?.type !== 'TransferContract') continue;
    const v = c.parameter?.value;
    if (!v || String(v.to_address || '').toLowerCase() !== hex) continue;
    const sun = Number(v.amount) || 0;
    if (sun <= 0) continue;
    out.push({
      key: row.txID,
      txHash: row.txID,
      chain: 'TRC20',
      coin: 'TRX',
      address,
      amount: sun / SUN_PER_TRX,
      timestampMs: Number(row.block_timestamp) || 0,
    });
  }
  return out;
}

async function tronWebFor(privateKeyHex?: string) {
  const { TronWeb } = await import('tronweb');
  return new TronWeb({ fullHost: 'https://api.trongrid.io', headers: tronHeaders(), privateKey: privateKeyHex });
}

export async function tronBalanceSun(address: string): Promise<number> {
  const tw = await tronWebFor();
  return Number(await tw.trx.getBalance(address));
}

/** Send `sun` TRX from the player's address to `to`. The deposit address pays its own bandwidth. */
export async function tronSweepTrx(userId: string, to: string, sun: number): Promise<string> {
  const node = await tronNode(userId);
  const pk = node.privateKey.replace(/^0x/, '');
  const tw = await tronWebFor(pk);
  const from = tronAddressFromEvm(node.address);
  const unsigned = await tw.transactionBuilder.sendTrx(to, sun, from);
  const signed = await tw.trx.sign(unsigned, pk);
  const res = (await tw.trx.sendRawTransaction(signed)) as { result?: boolean; txid?: string; code?: string };
  if (!res.result) throw new Error(`TRX sweep was not accepted${res.code ? ` (${res.code})` : ''}.`);
  return res.txid || String((signed as { txID?: string }).txID || '');
}
