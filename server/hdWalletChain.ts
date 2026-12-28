/**
 * ethers v6 implementation of `HdChain` for BSC (BEP20): USDT, USDC and native BNB.
 * Secrets come from process.env only and never leave this module.
 */
import {
  BNB_TRANSFER_GAS,
  BSC_TOKENS,
  BSC_USDC_CONTRACT,
  BSC_USDT_CONTRACT,
  type BnbTransfer,
  type BscToken,
  type HdChain,
  type HdConfig,
  type TransferLog,
} from './hdWalletCore.ts';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
];

type Ethers = typeof import('ethers');
let ethersMod: Ethers | null = null;
async function loadEthers(): Promise<Ethers> {
  if (!ethersMod) ethersMod = await import('ethers');
  return ethersMod;
}

function mnemonicFromEnv(): string {
  return (process.env.HD_WALLET_MNEMONIC || '').trim().replace(/\s+/g, ' ');
}

export interface HdDeriver {
  addressForPath(path: string): Promise<string>;
}

/** Derives deposit addresses; caches the account-level node so each user costs two child derivations. */
export async function createHdDeriver(): Promise<HdDeriver> {
  const ethers = await loadEthers();
  const root = ethers.HDNodeWallet.fromPhrase(mnemonicFromEnv(), undefined, "m/44'/60'/0'");
  const cache = new Map<number, InstanceType<typeof ethers.HDNodeWallet>>();
  return {
    async addressForPath(path: string): Promise<string> {
      const m = /^m\/44'\/60'\/0'\/(\d+)\/(\d+)$/.exec(path);
      if (!m) throw new Error('Unsupported derivation path.');
      const a = Number(m[1]);
      let level = cache.get(a);
      if (!level) {
        level = root.deriveChild(a);
        if (cache.size > 5000) cache.clear();
        cache.set(a, level);
      }
      return level.deriveChild(Number(m[2])).address.toLowerCase();
    },
  };
}

/** Extra reads the BNB watcher needs (not part of the USDT-only test interface). */
export interface BscBnbReader {
  balanceAt(address: string, block: number): Promise<bigint>;
  nonceAt(address: string, block: number): Promise<number>;
  /** Successful plain BNB transfers in [fromBlock, toBlock] to any of `toAddresses` (lower-case). */
  bnbTransfersTo(toAddresses: Set<string>, fromBlock: number, toBlock: number): Promise<BnbTransfer[]>;
  /** The gas-station wallet's address (lower-case), or null when no key is set. */
  gasStationAddress(): string | null;
}

export async function createBscChain(cfg: HdConfig): Promise<HdChain & BscBnbReader> {
  const ethers = await loadEthers();
  const network = ethers.Network.from(56);
  const providers = cfg.rpcUrls.map(
    (u) => new ethers.JsonRpcProvider(u, network, { staticNetwork: network, batchMaxCount: 1 })
  );
  const provider = providers[0];

  /** Try each RPC in turn; throw one readable error listing why each failed. */
  async function failover<T>(fn: (p: InstanceType<typeof ethers.JsonRpcProvider>) => Promise<T>): Promise<T> {
    const errors: string[] = [];
    for (const p of providers) {
      try {
        return await fn(p);
      } catch (err) {
        const e = err as { shortMessage?: string; message?: string; info?: { responseBody?: string } };
        const body = e.info?.responseBody ? ` ${e.info.responseBody}` : '';
        errors.push(`${(p._getConnection().url || '').replace(/\/\/([^/]+).*/, '//$1')}: ${(e.shortMessage || e.message || 'error')}${body}`.slice(0, 260));
      }
    }
    throw new Error(errors.join(' || '));
  }

  const root = ethers.HDNodeWallet.fromPhrase(mnemonicFromEnv(), undefined, "m/44'/60'/0'");
  const readToken = (p: InstanceType<typeof ethers.JsonRpcProvider>, t: BscToken = 'USDT') =>
    new ethers.Contract(BSC_TOKENS[t], ERC20_ABI, p);
  const token = new ethers.Contract(BSC_USDT_CONTRACT, ERC20_ABI, provider);
  const tokenByAddress = new Map<string, BscToken>([
    [BSC_USDT_CONTRACT, 'USDT'],
    [BSC_USDC_CONTRACT, 'USDC'],
  ]);

  const gasKey = (process.env.HD_GAS_STATION_PRIVATE_KEY || '').trim();
  const gasWallet = gasKey
    ? new ethers.Wallet(gasKey.startsWith('0x') ? gasKey : `0x${gasKey}`, provider)
    : null;

  function walletForPath(path: string) {
    const m = /^m\/44'\/60'\/0'\/(\d+)\/(\d+)$/.exec(path);
    if (!m) throw new Error('Unsupported derivation path.');
    const node = root.deriveChild(Number(m[1])).deriveChild(Number(m[2]));
    return new ethers.Wallet(node.privateKey, provider);
  }

  return {
    async getBlockNumber() {
      return failover((p) => p.getBlockNumber());
    },
    async getTransferLogs(toAddresses, fromBlock, toBlock) {
      const padded = toAddresses.map((a) => ethers.zeroPadValue(a, 32));
      const logs = await failover((p) => p.getLogs({
        address: [BSC_USDT_CONTRACT, BSC_USDC_CONTRACT],
        topics: [TRANSFER_TOPIC, null, padded],
        fromBlock,
        toBlock,
      }));
      return logs.flatMap<TransferLog>((l) => {
        const t = tokenByAddress.get(l.address.toLowerCase());
        if (!t) return [];
        return [{
          txHash: l.transactionHash,
          logIndex: l.index,
          blockNumber: l.blockNumber,
          to: ethers.getAddress(`0x${l.topics[2].slice(26)}`).toLowerCase(),
          amountRaw: BigInt(l.data),
          token: t,
        }];
      });
    },
    async usdtBalance(address) {
      return (await failover((p) => readToken(p).balanceOf(address))) as bigint;
    },
    async tokenBalance(t, address) {
      return (await failover((p) => readToken(p, t).balanceOf(address))) as bigint;
    },
    async balanceAt(address, block) {
      return failover((p) => p.getBalance(address, block));
    },
    async nonceAt(address, block) {
      return failover((p) => p.getTransactionCount(address, block));
    },
    async bnbTransfersTo(toAddresses, fromBlock, toBlock) {
      const out: BnbTransfer[] = [];
      for (let n = fromBlock; n <= toBlock; n += 1) {
        const block = await failover((p) => p.getBlock(n, true));
        if (!block) throw new Error(`Block ${n} is not available yet.`);
        for (const tx of block.prefetchedTransactions) {
          const to = (tx.to || '').toLowerCase();
          if (!to || tx.value <= 0n || !toAddresses.has(to)) continue;
          // A payment to a plain wallet cannot revert, but check the receipt anyway.
          const receipt = await failover((p) => p.getTransactionReceipt(tx.hash));
          if (!receipt || receipt.status !== 1) continue;
          out.push({ txHash: tx.hash.toLowerCase(), blockNumber: n, from: tx.from.toLowerCase(), to, valueWei: tx.value });
        }
      }
      return out;
    },
    gasStationAddress() {
      return gasWallet ? gasWallet.address.toLowerCase() : null;
    },
    async bnbBalance(address) {
      return failover((p) => p.getBalance(address));
    },
    async gasPrice() {
      const fee = await failover((p) => p.getFeeData());
      return fee.gasPrice ?? 3_000_000_000n;
    },
    async topUpGas(to, wei) {
      if (!gasWallet) throw new Error('Gas station wallet is not configured.');
      const tx = await gasWallet.sendTransaction({ to, value: wei });
      const receipt = await tx.wait(1, 90_000);
      if (!receipt || receipt.status !== 1) throw new Error('Gas top-up transaction failed.');
      return tx.hash;
    },
    async sweepToken(path, t, to, amountRaw) {
      const signer = walletForPath(path);
      const contract = new ethers.Contract(BSC_TOKENS[t], ERC20_ABI, signer);
      const tx = await contract.transfer(to, amountRaw);
      const receipt = await tx.wait(1, 90_000);
      if (!receipt || receipt.status !== 1) throw new Error(`${t} sweep transaction failed.`);
      return tx.hash as string;
    },
    async sweepBnb(path, to, wei, gasPrice) {
      const signer = walletForPath(path);
      // Legacy gas price, set exactly, so balance = value + 21000 × gasPrice and nothing is short.
      const tx = await signer.sendTransaction({ to, value: wei, gasLimit: BNB_TRANSFER_GAS, gasPrice, type: 0 });
      const receipt = await tx.wait(1, 90_000);
      if (!receipt || receipt.status !== 1) throw new Error('BNB sweep transaction failed.');
      return tx.hash;
    },
    async sweep(path, to, amountRaw) {
      const signer = walletForPath(path);
      const contract = token.connect(signer) as InstanceType<typeof ethers.Contract>;
      const tx = await contract.transfer(to, amountRaw);
      const receipt = await tx.wait(1, 90_000);
      if (!receipt || receipt.status !== 1) throw new Error('Sweep transaction failed.');
      return tx.hash as string;
    },
  };
}
