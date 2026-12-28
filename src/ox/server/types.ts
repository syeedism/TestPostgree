import { CurrencyCode } from '../shared/catalog.ts';

export interface WalletBalances {
  balances: Record<CurrencyCode, number>;
  vault: Record<CurrencyCode, number>;
  activeCurrency: CurrencyCode;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: 'deposit' | 'withdraw' | 'bet' | 'win' | 'vault_in' | 'vault_out' | 'swap' | 'faucet';
  currency: CurrencyCode;
  amount: number;
  balanceAfter: number;
  meta?: Record<string, unknown>;
  createdAt: string;
}

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: 'player' | 'admin';
  hostUserId?: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  role: 'player' | 'admin';
  hostUserId?: string;
  createdAt: string;
}

export interface SeedPair {
  id: string;
  userId: string;
  serverSeed: string;
  serverSeedHash: string;
  nextServerSeed: string;
  nextServerSeedHash: string;
  clientSeed: string;
  nonce: number;
  revealed: boolean;
  createdAt: string;
  rotatedAt?: string;
}

export interface PublicSeedPair {
  id: string;
  serverSeedHash: string;
  nextServerSeedHash: string;
  clientSeed: string;
  nonce: number;
  serverSeed?: string;
  revealed: boolean;
  createdAt: string;
  rotatedAt?: string;
}

export interface BetRecord {
  id: string;
  userId: string;
  username: string;
  game: string;
  currency: CurrencyCode;
  amount: number;
  multiplier: number;
  payout: number;
  profit: number;
  win: boolean;
  serverSeedHash: string;
  serverSeed?: string;
  clientSeed: string;
  nonce: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  createdAt: string;
}

export interface GameSessionRecord {
  id: string;
  userId: string;
  game: string;
  currency: CurrencyCode;
  betAmount: number;
  status: 'active' | 'won' | 'lost' | 'cashed_out';
  multiplier: number;
  payout: number;
  nonce: number;
  seedPairId: string;
  serverSeedHash: string;
  clientSeed: string;
  secretState: Record<string, unknown>;
  publicState: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Drop-in adapter interface for mounting Ox Originals into any mother casino
 * (e.g., Valence / TestPostgree using PostgreSQL + Drizzle ORM).
 */
export interface OriginalsHostAdapter {
  readonly modeName: string;
  createUser(input: { username: string; email: string; password: string; hostUserId?: string }): Promise<PublicUser>;
  authenticateUser(identifier: string, password: string): Promise<PublicUser | null>;
  getUserById(userId: string): Promise<PublicUser | null>;
  upsertHostUser(hostUser: { hostUserId: string; username: string; email?: string; initialBalanceUsd?: number }): Promise<PublicUser>;

  createSessionToken(userId: string): Promise<string>;
  verifySessionToken(token: string): Promise<PublicUser | null>;
  revokeSessionToken(token: string): Promise<void>;

  getWallet(userId: string): Promise<WalletBalances>;
  setActiveCurrency(userId: string, currency: CurrencyCode): Promise<WalletBalances>;
  debit(userId: string, currency: CurrencyCode, amount: number, meta?: Record<string, unknown>): Promise<number>;
  credit(userId: string, currency: CurrencyCode, amount: number, type: WalletTransaction['type'], meta?: Record<string, unknown>): Promise<number>;
  transferVault(userId: string, currency: CurrencyCode, amount: number, direction: 'in' | 'out'): Promise<WalletBalances>;
  swapCurrency(userId: string, from: CurrencyCode, to: CurrencyCode, amount: number): Promise<WalletBalances>;
  getTransactions(userId: string, limit?: number): Promise<WalletTransaction[]>;

  getActiveSeeds(userId: string): Promise<SeedPair>;
  getSeedHistory(userId: string, limit?: number): Promise<PublicSeedPair[]>;
  updateClientSeed(userId: string, clientSeed: string): Promise<PublicSeedPair>;
  rotateServerSeed(userId: string): Promise<{ previous: PublicSeedPair; active: PublicSeedPair }>;
  incrementNonce(userId: string): Promise<SeedPair>;

  recordBet(bet: Omit<BetRecord, 'id' | 'createdAt'>): Promise<BetRecord>;
  getBetById(betId: string): Promise<BetRecord | null>;
  getLiveBets(limit?: number): Promise<BetRecord[]>;
  getHighRollerBets(limit?: number): Promise<BetRecord[]>;
  getUserBets(userId: string, limit?: number): Promise<BetRecord[]>;

  getActiveGameSession(userId: string, game: string): Promise<GameSessionRecord | null>;
  saveGameSession(session: GameSessionRecord): Promise<GameSessionRecord>;
}
