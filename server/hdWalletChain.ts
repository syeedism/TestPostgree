/**
 * ethers v6 implementation of `HdChain` for BSC USDT (BEP20).
 * Secrets come from process.env only and never leave this module.
 */
import {
  BSC_USDT_CONTRACT,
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

export async function createBscChain(cfg: HdConfig): Promise<HdChain> {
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
  const readToken = (p: InstanceType<typeof ethers.JsonRpcProvider>) =>
    new ethers.Contract(BSC_USDT_CONTRACT, ERC20_ABI, p);
  const token = new ethers.Contract(BSC_USDT_CONTRACT, ERC20_ABI, provider);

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
        address: BSC_USDT_CONTRACT,
        topics: [TRANSFER_TOPIC, null, padded],
        fromBlock,
        toBlock,
      }));
      return logs.map<TransferLog>((l) => ({
        txHash: l.transactionHash,
        logIndex: l.index,
        blockNumber: l.blockNumber,
        to: ethers.getAddress(`0x${l.topics[2].slice(26)}`).toLowerCase(),
        amountRaw: BigInt(l.data),
      }));
    },
    async usdtBalance(address) {
      return (await failover((p) => readToken(p).balanceOf(address))) as bigint;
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
