import type { OriginalsAppGame } from '../src/lib/originalsSingleShot';
import type { VipTierId } from '../src/lib/vip.ts';

export type Currency = 'USDT';

export type UsdtNetwork = 'ERC20' | 'BEP20';

export type WalletType = 'main' | 'rain' | 'bonus';

/** Games retired from the platform. Kept only so historical bet records still render. */
export type LegacyGameType =
  | 'mines'
  | 'dice'
  | 'tower'
  | 'aurelia_tower'
  | 'chrono_drop'
  | 'coin_flip'
  | 'target_drop'
  | 'blackjack'
  | 'baccarat'
  | 'limbo'
  | 'keno'
  | 'crash'
  | 'slide'
  | 'color_game'
  | 'sands_of_amun'
  | 'aurelia_keno';
/** originals_ox: every Ox Originals game in the floating window (the game itself is in gameData.oxGame). */
/** pc_casino / pc_sports: Polygon Casinos games and sportsbook (the provider's game is in gameData.pcGame). */
/** hd_sports: HourDrop's own sportsbook (server/hdSports.ts). */
export type GameType = 'ludo' | 'poker' | 'originals_dice' | 'originals_ox' | 'pc_casino' | 'pc_sports' | 'hd_sports' | OriginalsAppGame;

export type ColorGameChoice = 'red' | 'green' | 'violet';
export type GameHouseEdges = Partial<Record<GameType, number>>;

export type KenoRisk = 'low' | 'medium' | 'high';
export type AureliaTowerRisk = 'low' | 'medium' | 'high' | 'extreme';
export type ChronoDropRisk = 'steady' | 'balanced' | 'surge';
export type ChronoDropRows = 8 | 12 | 16;
export type CoinFlipSide = 'heads' | 'tails';

export interface AureliaTowerSession {
  id: string;
  betId: string;
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  risk: AureliaTowerRisk;
  floors: number[][];
  clearedFloors: number[];
  currentFloor: number;
  multiplier: number;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
}

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export type AuthMethod = 'local' | 'google';

export interface WalletBalances {
  USDT: number;
}

export interface DepositAddresses {
  ERC20: string;
  BEP20: string;
}

export interface KycRecord {
  /** Set when the documents are held by AEGT instead of by us. */
  aegtRef?: string;
  status: KycStatus;
  fullName?: string;
  country?: string;
  dateOfBirth?: string;
  documentType?: 'passport' | 'national_id' | 'drivers_license';
  documentNumberMasked?: string;
  documentHash?: string;
  frontDocumentEncrypted?: string;
  frontDocumentMimeType?: string;
  backDocumentEncrypted?: string;
  backDocumentMimeType?: string;
  documentCaptureConfirmed?: boolean;
  livenessCheckConfirmed?: boolean;
  submittedAt?: number;
  verifiedAt?: number;
  rejectionReason?: string;
}

export interface TwoFactorRecord {
  enabled: boolean;
  secret?: string;
  pendingSecret?: string;
  recoveryCodeHashes: string[];
  enabledAt?: number;
}

export interface SeedHistoryEntry {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  maxNonce: number;
  rotatedAt: number;
}

export interface FairnessState {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  history: SeedHistoryEntry[];
}

export type TransactionStatus = 'pending' | 'approved' | 'rejected';

export interface TransactionRecord {
  id: string;
  userId: string;
  type:
    | 'deposit'
    | 'withdrawal'
    | 'swap'
    | 'airdrop'
    | 'vault'
    | 'bet'
    | 'payout'
    | 'tip'
    | 'admin_adjustment'
    | 'rain_unlock'
    | 'bonus_unlock';
  currency: Currency;
  network?: string;
  walletType?: WalletType;
  amount: number;
  usdValue: number;
  details: string;
  status?: TransactionStatus;
  address?: string;
  txHash?: string;
  reviewedAt?: number;
  reviewedBy?: string;
  adminNote?: string;
  /** Withdrawals: when the admin started paying it. The player can no longer cancel. */
  processingAt?: number;
  createdAt: number;
}

export interface OriginalsSession {
  id: string;
  kitId: string;
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  params: Record<string, unknown>;
  /** Public progress only; hidden info is re-derived from the seeds on every step. */
  state: Record<string, unknown> & { step: number; multiplier: number };
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
}

export interface MinesSession {
  id: string;
  betId: string;
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  minesCount: number;
  minePositions: number[];
  revealedTiles: number[];
  multiplier: number;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
}

export type TowerDifficulty = 'easy' | 'medium' | 'hard';

export interface TowerSession {
  id: string;
  betId: string;
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  difficulty: TowerDifficulty;
  floors: number[][]; // bomb column indices per floor (0..7)
  clearedFloors: number[]; // chosen column index per cleared floor
  currentFloor: number;
  multiplier: number;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
}

export interface PlayingCard {
  rank: string;
  suit: 'S' | 'H' | 'D' | 'C';
  value: number;
}

export interface BlackjackSession {
  id: string;
  betId: string;
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  doubled: boolean;
  deck: PlayingCard[];
  deckIndex: number;
  playerHand: PlayingCard[];
  dealerHand: PlayingCard[];
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
}

export interface UserRecord {
  id: string;
  username: string;
  avatarUrl?: string;
  email: string;
  authMethod: AuthMethod;
  firebaseUid?: string;
  passwordHash?: string;
  browserRestoreHash?: string;
  isAdmin: boolean;
  suspended: boolean;
  suspensionReason?: string;
  balances: WalletBalances;
  rainBalanceUsdt: number;
  bonusBalanceUsdt: number;
  depositAddresses: DepositAddresses;
  totalDepositedUsd: number;
  hasDeposited: boolean;
  depositWagerRemainingUsd: number;
  rainWagerRemainingUsd: number;
  rainWagerTargetUsd?: number;
  bonusWagerRemainingUsd: number;
  bonusWagerTargetUsd?: number;
  /** Admin-set max the player can move from Bonus Wallet to Main in one transfer (0 / unset = site default). */
  bonusTransferCapUsd?: number;
  /** Max transfer that came with a claimed cash code; cleared at the next Bonus Wallet transfer. */
  codeTransferCapUsd?: number;
  wagerCompletedUsd: number;
  wagerLedger?: WagerLedgerEntry[];
  rainBypassRequirements?: boolean;
  /** When a timed rain bypass ends (unset = no end). */
  rainBypassUntil?: number;
  wagerMilestones?: UserWagerMilestone[];
  /** VIP badge granted by an admin. The displayed tier is max(earned by wager, this). */
  vipBadgeOverride?: VipTierId;
  kyc: KycRecord;
  twoFactor: TwoFactorRecord;
  fairness: FairnessState;
  activeMines?: MinesSession;
  /** In-progress Originals Kit stepwise round (Mines, Hilo, Chicken, Dragon Tower, Snakes). */
  activeOriginals?: OriginalsSession;
  /** Weekly/monthly rakeback accrual (Main + Rain wallet wagers only). */
  rakeback?: RakebackState;
  /** Affiliate / referral program state. */
  affiliate?: AffiliateState;
  /** When this player received the one-time deposit match bonus. */
  depositMatchClaimedAt?: number;
  activeTower?: TowerSession;
  activeBlackjack?: BlackjackSession;
  theme?: 'dark' | 'light';
  emailPromosEnabled?: boolean;
  createdAt: number;
  lastActiveAt: number;
}

export interface UserWagerMilestone {
  id: string;
  title: string;
  targetWagerUsd: number;
  progressWagerUsd: number;
  minOdd: number;
  rewardUsdt: number;
  walletType: 'main' | 'bonus';
  wagerMultiplier: number;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  createdAt: number;
  completedAt?: number;
  createdBy: string;
}

export interface WagerRaceEntry {
  userId: string;
  username: string;
  avatarUrl?: string;
  wagerUsd: number;
  updatedAt: number;
}

export interface WagerRaceWinner {
  rank: number;
  userId: string;
  username: string;
  avatarUrl?: string;
  wagerUsd: number;
  sharePercent: number;
  rewardUsdt: number;
  walletType: 'main' | 'bonus';
  paidAt: number;
}

export interface WagerRaceRecord {
  id: string;
  title: string;
  prizePoolUsdt: number;
  prizeSplits: number[];
  minOdd: number;
  walletType: 'main' | 'bonus';
  wagerMultiplier: number;
  status: 'LIVE' | 'ENDED' | 'CANCELLED';
  startedAt: number;
  endsAt: number;
  endedAt?: number;
  createdBy: string;
  entries: Record<string, WagerRaceEntry>;
  winners: WagerRaceWinner[];
  totalDistributedUsdt: number;
}

export interface AffiliateState {
  /** Public referral code (also in the link ?ref=CODE). */
  code?: string;
  codeChangedAt?: number;
  /** Set on the referred player: who invited them. */
  referredBy?: string;
  referredAt?: number;
  /** Referred player: first qualifying deposit has been processed. */
  firstDepositPaid?: boolean;
  /** Referred player: total this player has earned for their referrer. */
  earnedForReferrerUsd: number;
  /** Affiliate: earnings waiting to be claimed / lifetime / already claimed. */
  pendingUsd: number;
  totalEarnedUsd: number;
  claimedUsd: number;
  referralCount: number;
}

export interface RakebackState {
  weekStart: number;
  weekWagerUsd: number;
  monthStart: number;
  monthWagerUsd: number;
  pendingWeekWagerUsd: number;
  pendingMonthWagerUsd: number;
}

export interface WagerLedgerEntry {
  amountUsd: number;
  odd: number;
  at: number;
}

export interface BetRecord {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  game: GameType | LegacyGameType;
  currency: Currency;
  walletType?: WalletType;
  betAmount: number;
  betUsd: number;
  multiplier: number;
  payoutAmount: number;
  payoutUsd: number;
  profitAmount: number;
  won: boolean;
  qualifiesForWager?: boolean;
  wagerCreditedUsd?: number;
  summary: string;
  serverSeedHash: string;
  serverSeedRevealed?: string;
  clientSeed: string;
  nonce: number;
  gameData: Record<string, unknown>;
  createdAt: number;
}

export type RainType = 'balance' | 'wager' | 'admin';

export interface RainClaim {
  userId: string;
  username: string;
  avatarUrl?: string;
  balanceUsdAtClaim: number;
  wagerUsdAtClaim?: number;
  usdAmount: number;
  cryptoAmount: number;
  currency: Currency;
  percent: number;
  claimedAt: number;
}

export interface RainParticipant {
  userId: string;
  username: string;
  avatarUrl?: string;
  balanceUsdAtJoin: number;
  wagerUsdAtJoin?: number;
  joinedAt: number;
  isBot?: boolean;
}

export interface RainRound {
  roundId: string;
  rainType?: RainType;
  status: 'LIVE' | 'CLOSED';
  startedAt: number;
  endsAt: number;
  joinWindowMinutes?: number;
  rewardPercent: number;
  minBalanceUsd: number;
  maxClaimUsd: number;
  wagerPotUsd?: number;
  minWagerUsd?: number;
  minOdd?: number;
  lookbackDays?: number;
  botJoinTargetCount?: number;
  selectedBotIds?: string[];
  payoutCurrency: Currency;
  participants: RainParticipant[];
  claims: RainClaim[];
  totalUsdDistributed: number;
  totalCryptoDistributed: number;
}

export type AnnouncementTone = 'emerald' | 'cyan' | 'amber' | 'rose';
export type AnnouncementCtaTarget = 'none' | 'wallet' | 'rain' | 'games';

/** One line of the job list on the maintenance poster. */
export interface MaintenanceJob {
  id: string;
  text: string;
  done: boolean;
}

export interface MaintenanceUpdate {
  id: string;
  text: string;
  at: string;
}

export interface SiteSettings {
  siteName: string;
  heroHeadline: string;
  heroSubtitle: string;
  heroCtaLabel: string;
  footerTagline: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementTone: AnnouncementTone;
  announcementCtaLabel: string;
  announcementCtaTarget: AnnouncementCtaTarget;
  /** Futures trading (admin-controlled; off until enabled). */
  /** Player-created cash codes (funded from the creator's Main Wallet). */
  userCashCodesEnabled?: boolean;
  playerTipsEnabled?: boolean;
  playerTipMinUsd?: number;
  playerTipMaxUsd?: number;
  playerTipDailyCapUsd?: number;
  rakebackEnabled?: boolean;
  rakebackWeeklyPct?: number;
  rakebackMonthlyPct?: number;
  rakebackWagerMultiplier?: number;
  rakebackMaxPayoutUsd?: number;
  rakebackMinClaimUsd?: number;
  affiliateEnabled?: boolean;
  affiliateWagerPct?: number;
  affiliateDepositPct?: number;
  affiliateDepositFirstOnly?: boolean;
  affiliateFirstDepositBonusUsd?: number;
  affiliateMinDepositUsd?: number;
  affiliateMaxPerReferralUsd?: number;
  affiliateWagerMultiplier?: number;
  affiliateMinClaimUsd?: number;
  /** Max total escrow (amount x uses) for a single player code. */
  userCashCodeMaxTotalUsd?: number;
  /** Max claims allowed on a single player code. */
  userCashCodeMaxUses?: number;
  /** Max total a player may lock into new codes per rolling 24h. */
  userCashCodeDailyCapUsd?: number;
  /** Wager multiplier applied to claimers (0 = credited to Main Wallet, >0 = Bonus Wallet). */
  userCashCodeWagerMultiplier?: number;
  /** Hours until an unclaimed player code expires and refunds. */
  userCashCodeExpiryHours?: number;
  futuresEnabled?: boolean;
  futuresMaxLeverage?: number;
  futuresMaxMarginUsd?: number;
  /** Fee as a percent of notional, charged when a position opens. */
  futuresFeePercent?: number;
  /** Market ids (e.g. 'btc') admins switched off for new positions. */
  futuresDisabledMarkets?: string[];
  /** Master switch for automatic Rainbot chat posts (default on). */
  rainbotEnabled?: boolean;
  /** Display name for Rainbot chat posts. */
  rainbotName?: string;
  /** Per-message on/off and custom wording (see src/lib/rainbotMessages.ts). */
  rainbotMessages?: Partial<
    Record<'balanceStart' | 'balanceReport' | 'wagerStart' | 'wagerReport', { enabled?: boolean; template?: string }>
  >;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  /** Poster headline shown to players during maintenance. */
  maintenanceHeadline?: string;
  /** Line above the progress bar, e.g. "SYSTEM UPGRADE IN PROGRESS". */
  maintenanceStatusText?: string;
  /** 0-100 progress shown on the poster; null hides the bar. */
  maintenanceProgressPct?: number | null;
  /** ISO time maintenance is expected to end ('' = not set). */
  maintenanceComebackAt?: string;
  /** Status board posts shown on the maintenance poster (newest first). */
  maintenanceUpdates?: MaintenanceUpdate[];
  /** Numbered job list on the maintenance poster ([] = hidden). */
  maintenanceJobs?: MaintenanceJob[];
  /** Show the AEGT Verified badge on the maintenance poster. */
  maintenanceShowBadge?: boolean;
  /** Colour theme of the maintenance poster. */
  maintenanceTheme?: 'midnight' | 'ember' | 'emerald' | 'violet';
  registrationsOpen: boolean;
  chatEnabled: boolean;
  botsEnabled: boolean;
  cashCodesEnabled: boolean;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  /** Reason players see on the withdraw page while withdrawals are off. */
  withdrawalsPausedMessage: string;
  minWithdrawalUsd: number;
  maxWithdrawalUsd: number;
  requireKycForWithdrawal: boolean;
  disabledGames: GameType[];
  minBetUsdt: number;
  maxBetUsdt: number;
  maxPayoutUsdt: number;
  welcomeBonusEnabled: boolean;
  welcomeBonusUsdt: number;
  welcomeBonusWallet: 'bonus' | 'main';
  welcomeBonusWagerMult: number;
  /** One-time bonus for linking the Android app (Bonus Wallet, with a wager requirement). */
  appBonusEnabled: boolean;
  /** Cash paid to the Main Wallet when a player reaches a VIP tier by wagering (once per tier). */
  vipUpgradeBonusEnabled?: boolean;
  vipUpgradeBonusUsd?: Record<string, number>;
  appBonusUsdt: number;
  appBonusWagerMult: number;
  /** Largest single bonus the admin AI assistant may propose (0 = AI bonuses disabled). */
  adminAiMaxBonusUsd: number;
  /** Default max a player can move from Bonus Wallet to Main (0 = no cap). Anything above it is removed after the transfer. */
  bonusMaxTransferUsd?: number;
  /** Deposit match promo: one matched deposit per player. */
  /** Admin-edited look (colors, corners, animation). Empty = built-in look. */
  uiTheme?: import('../src/lib/uiTheme.ts').UiTheme;
  depositMatchEnabled?: boolean;
  depositMatchPercent?: number;
  depositMatchMinUsd?: number;
  depositMatchMaxBonusUsd?: number;
  depositMatchWagerMult?: number;
  /** Name the admin AI bot uses when it posts in chat or DMs players. */
  aiBotName?: string;
  /** Any player can ask zyp questions in live chat (no tools, no player data). */
  zypPublicEnabled?: boolean;
  supportEmail: string;
  telegramUrl: string;
  discordUrl: string;
  xUrl: string;
  emailDepositAlertsEnabled?: boolean;
  emailWithdrawAlertsEnabled?: boolean;
  emailPromotionsEnabled?: boolean;
  emailAutoPromoOnBanner?: boolean;
  promoAnimation?: 'slide' | 'flip';
}

export interface RainConfig {
  rewardPercent: number;
  minBalanceUsd: number;
  maxClaimUsd: number;
  dropIntervalMinutes: number;
  claimWindowMinutes: number;
  payoutCurrency: Currency;
  autoRainEnabled: boolean;
  wagerRainEnabled: boolean;
  wagerRainPotUsd: number;
  wagerRainMinWagerUsd: number;
  wagerRainMinOdd: number;
  wagerRainLookbackDays: number;
  wagerRainIntervalMinutes: number;
  wagerRainJoinWindowMinutes: number;
  /** Players must have deposited at least this much (USD) to join Wager Rain. 0 = no deposit needed. */
  wagerRainMinDepositUsd?: number;
  /** Count only deposits from the last N days (0 = all-time deposits). */
  wagerRainDepositWithinDays?: number;
  /** One-off scheduled drop time (epoch ms). The next Wager Rain pays out at exactly this time. 0/unset = normal cycle. */
  wagerRainNextDropAt?: number;
  /** Deposit rule frozen when the current Wager Rain round started, so "apply from next rain" never changes a live round. */
  wagerRainRoundRule?: { roundId: string; minDepositUsd: number; depositWithinDays: number };
  /** Bot joiners per rain type (admin-controlled; see src/lib/rainBots.ts). */
  botBalanceRainMinCount?: number;
  botBalanceRainMaxCount?: number;
  botBalanceRainShareMinUsd?: number;
  botBalanceRainShareMaxUsd?: number;
  botWagerRainMinCount?: number;
  botWagerRainMaxCount?: number;
  botWagerRainShareMinUsd?: number;
  botWagerRainShareMaxUsd?: number;
  gameHouseEdges?: GameHouseEdges;
  siteSettings?: SiteSettings;
  rates: {
    USDT: number;
  };
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  isAdmin?: boolean;
  type:
    | 'user'
    | 'rainbot_live'
    | 'rainbot_claim'
    | 'rainbot_report'
    | 'coindrop_live'
    | 'coindrop_report'
    | 'trivia_live'
    | 'trivia_winner'
    | 'admin_notice'
    | 'chat_game'
    | 'chat_duel'
    | 'system';
  text: string;
  meta?: Record<string, unknown>;
  createdAt: number;
}

export interface PromoBannerConfig {
  id: string;
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  /** 'wallet' | 'rain' | 'games', or an external http(s) link set by an admin. */
  ctaTarget: string;
  accentColor: 'emerald' | 'amber' | 'aurora';
  createdAt: number;
  updatedAt: number;
}

export interface DepositCurrencyConfig {
  id: string;
  symbol: string;
  name: string;
  network: string;
  address: string;
  usdRate: number;
  minDepositUsd: number;
  enabled: boolean;
  isDefault?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AdminAuditLog {
  id: string;
  adminEmail: string;
  action: string;
  targetUserId?: string;
  targetUsername?: string;
  reason: string;
  createdAt: number;
}

export interface BotUserRecord {
  id: string;
  username: string;
  avatarUrl?: string;
  rainAmountUsd: number;
  chatEnabled: boolean;
  rainEnabled: boolean;
  customPhrases?: string[];
  lastChattedAt?: number;
  lastClaimedRoundId?: string;
  createdAt: number;
}

export interface SupportMessage {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  text: string;
  /** Optional picture attached to the message (served by /api/support/media/:id). */
  mediaId?: string;
  mediaMime?: string;
  readByAdmin: boolean;
  readByUser: boolean;
  createdAt: number;
}

export interface CashCodeClaim {
  userId: string;
  username: string;
  amountUsdt: number;
  wagerRequiredUsd: number;
  claimedAt: number;
}

export interface CashCodeRecord {
  id: string;
  code: string;
  amountUsdt: number;
  maxUses: number;
  wagerMultiplier: number; // 0 = no wager (Main Wallet), >0 = Bonus Wallet with Nx wager
  note?: string;
  enabled: boolean;
  expiresAt?: number | null;
  /** Claimers must have deposited at least this much in total (0 = no requirement). */
  minDepositUsd?: number;
  /** Bonus Wallet codes only: max the claimer can move to Main (0 = no limit). */
  maxTransferUsd?: number;
  /** Claimers must have wagered at least this much (qualifying bets) within the window (0 = none). */
  minWagerUsd?: number;
  /** Rolling window in hours for minWagerUsd (1-168). */
  minWagerWindowHours?: number;
  /** Set for player-created codes: funds are escrowed from the creator's Main Wallet. */
  createdByUserId?: string;
  createdByUsername?: string;
  /** Set once unclaimed escrow has been returned to the creator. */
  refundedAt?: number | null;
  claims: CashCodeClaim[];
  createdAt: number;
  updatedAt: number;
}

export interface CoinDropParticipant {
  userId: string;
  username: string;
  avatarUrl?: string;
  balanceUsdAtJoin: number;
  wagerUsdAtJoin: number;
  joinedAt: number;
}

export interface CoinDropClaim {
  userId: string;
  username: string;
  avatarUrl?: string;
  usdAmount: number;
  walletType: 'main' | 'bonus';
  claimedAt: number;
}

export interface CoinDropRecord {
  id: string;
  title: string;
  potUsdt: number;
  maxParticipants: number;
  minBalanceUsd: number;
  minWagerUsd: number;
  lookbackDays: number;
  minOdd: number;
  wagerMultiplier: number;
  status: 'LIVE' | 'ENDED';
  startedAt: number;
  endsAt: number;
  participants: CoinDropParticipant[];
  claims: CoinDropClaim[];
  totalDistributedUsd: number;
  createdBy: string;
  /** Player drop shown without the host's name. Other players see createdBy as 'anonymous'; admin sees the real host. */
  anonymous?: boolean;
}

export interface TriviaWinner {
  userId: string;
  username: string;
  avatarUrl?: string;
  amountUsdt: number;
  walletType: 'main' | 'bonus';
  answeredAt: number;
}

export interface TriviaDropRecord {
  id: string;
  question: string;
  hint?: string;
  answer: string;
  rewardUsdt: number;
  maxWinners: number;
  wagerMultiplier: number;
  status: 'LIVE' | 'SOLVED' | 'EXPIRED';
  startedAt: number;
  endsAt: number;
  winners: TriviaWinner[];
  createdBy: string;
}

export interface StoreState {
  users: Record<string, UserRecord>;
  bots: Record<string, BotUserRecord>;
  emailIndex: Record<string, string>;
  usernameIndex: Record<string, string>;
  kycDocumentHashes: Record<string, string>;
  transactions: TransactionRecord[];
  bets: BetRecord[];
  chatMessages: ChatMessage[];
  pinnedChatMessageId?: string | null;
  supportMessages: SupportMessage[];
  rainConfig: RainConfig;
  promoBanners: PromoBannerConfig[];
  depositCurrencies: DepositCurrencyConfig[];
  cashCodes: CashCodeRecord[];
  coinDrops: CoinDropRecord[];
  triviaDrops: TriviaDropRecord[];
  wagerRaces: WagerRaceRecord[];
  defaultPromoSeeded?: boolean;
  defaultBotsSeeded?: boolean;
  rainCycleV2Migrated?: boolean;
  defaultUsdtAddressV2Migrated?: boolean;
  wagerRainSeeded?: boolean;
  hourdropBrandV1Migrated?: boolean;
  currentRainRound: RainRound | null;
  nextRainAt: number;
  rainHistory: RainRound[];
  currentWagerRainRound: RainRound | null;
  nextWagerRainAt: number;
  wagerRainHistory: RainRound[];
  adminLogs: AdminAuditLog[];
  emailLogs?: EmailLogRecord[];
  ludoMatches?: LudoMatch[];
  futuresPositions?: FuturesPositionRecord[];
}

export type EmailLogCategory =
  | 'deposit_requested'
  | 'deposit_approved'
  | 'deposit_rejected'
  | 'withdraw_requested'
  | 'withdraw_approved'
  | 'withdraw_rejected'
  | 'vip_transfer'
  | 'password_reset'
  | 'promotion'
  | 'personal_offer'
  | 'test';

export type EmailLogStatus = 'sent' | 'queued_no_provider' | 'failed' | 'skipped_opt_out';

export interface EmailLogRecord {
  id: string;
  userId?: string;
  recipientEmail: string;
  category: EmailLogCategory;
  subject: string;
  status: EmailLogStatus;
  provider: 'smtp' | 'resend' | 'none';
  errorMessage?: string;
  createdAt: number;
}

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
export type LudoMode = 'pvp' | 'bots';
export type LudoMatchStatus = 'WAITING' | 'PLAYING' | 'FINISHED' | 'CANCELLED';
export type LudoTurnPhase = 'ROLL' | 'MOVE';

export interface LudoToken {
  id: number;
  progress: number;
}

export interface LudoSeat {
  seatIndex: number;
  color: LudoColor;
  userId: string;
  username: string;
  avatarUrl?: string;
  isBot: boolean;
  joinedAt: number;
  tokens: LudoToken[];
  finishedCount: number;
  capturesCount: number;
  forfeited?: boolean;
}

export interface LudoMoveEvent {
  seq: number;
  seatIndex: number;
  color: LudoColor;
  username: string;
  dice: number;
  tokenId: number | null;
  fromProgress: number;
  toProgress: number;
  captured: { seatIndex: number; color: LudoColor; tokenId: number; username: string }[];
  reachedHome: boolean;
  bonusTurn: boolean;
  reason?: string;
  at: number;
}

/** One futures position (open or settled). Settled rows double as trade history. */
export interface FuturesPositionRecord {
  id: string;
  userId: string;
  status: 'open' | 'closed';
  marketId: string;
  pairLabel: string;
  base: string;
  side: 'long' | 'short';
  margin: number;
  leverage: number;
  notional: number;
  size: number;
  entryPrice: number;
  liquidationPrice: number;
  openFee: number;
  takeProfit: number | null;
  stopLoss: number | null;
  openedAt: number;
  nonce: number;
  exitPrice?: number;
  reason?: 'manual' | 'tp' | 'sl' | 'liquidated';
  realizedPnl?: number;
  roePercent?: number;
  payout?: number;
  closedAt?: number;
  updatedAt: number;
}

export interface LudoMatch {
  id: string;
  mode: LudoMode;
  playerCount: 2 | 3 | 4;
  stakeUsdt: number;
  walletType: WalletType;
  houseEdgePercent: number;
  potUsdt: number;
  winnerPayoutUsdt: number;
  status: LudoMatchStatus;
  hostUserId: string;
  hostUsername: string;
  seats: LudoSeat[];
  currentTurnSeatIndex: number;
  turnPhase: LudoTurnPhase;
  diceValue: number | null;
  consecutiveSixes: number;
  legalTokenIds: number[];
  turnDeadlineAt: number;
  winnerSeatIndex?: number;
  winnerUserId?: string;
  winnerUsername?: string;
  moveSeq: number;
  lastMove?: LudoMoveEvent | null;
  recentMoves: LudoMoveEvent[];
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  rollCount: number;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  updatedAt: number;
}

export interface LudoLobbySummary {
  id: string;
  mode: LudoMode;
  playerCount: 2 | 3 | 4;
  stakeUsdt: number;
  walletType: WalletType;
  potUsdt: number;
  winnerPayoutUsdt: number;
  status: LudoMatchStatus;
  hostUserId: string;
  hostUsername: string;
  seats: {
    seatIndex: number;
    color: LudoColor;
    userId: string;
    username: string;
    avatarUrl?: string;
    isBot: boolean;
    finishedCount: number;
  }[];
  createdAt: number;
  startedAt?: number;
}

export type PokerSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type PokerRank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface PokerCard {
  rank: PokerRank;
  suit: PokerSuit;
}

export type PokerTableKind = 'cash' | 'tournament';
export type PokerTableVariant = 'texas_holdem' | 'all_in_fold';
export type PokerTableStatus = 'open' | 'running' | 'finished';
export type PokerGameStage = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type PokerActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export interface PokerSeatPublic {
  seatIndex: number;
  userId: string;
  username: string;
  avatarUrl?: string;
  stack: number;
  currentBet: number;
  totalHandContribution: number;
  folded: boolean;
  allIn: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  holeCards: PokerCard[] | null;
  lastAction?: string;
  handCategory?: string;
  eliminated?: boolean;
  finishPlace?: number;
}

export interface PokerTournamentPayout {
  userId: string;
  username: string;
  place: number;
  amount: number;
}

export interface PokerTableSummary {
  id: string;
  name: string;
  kind: PokerTableKind;
  variant: PokerTableVariant;
  isOfficial: boolean;
  isPromotional: boolean;
  promoNote?: string;
  shareCode: string;
  createdByUserId: string;
  createdByUsername: string;
  smallBlind: number;
  bigBlind: number;
  minBuyIn: number;
  maxBuyIn: number;
  startingStack: number;
  tournamentBuyIn: number;
  guaranteedPrize: number;
  prizePool: number;
  blindIntervalMinutes: number;
  blindLevel: number;
  maxSeats: number;
  seatedCount: number;
  registeredCount: number;
  isPasscodeProtected: boolean;
  hostFundedPrize: boolean;
  /** User-hosted buy-in: entry fees are paid to the host when the tournament starts (the host funds the prize pot). */
  hostEarnsFees?: boolean;
  /** Admin freeroll entry requirements: total deposits, and wagering within the last N hours. */
  reqMinDepositUsd?: number;
  reqMinWagerUsd?: number;
  reqWagerWindowHours?: number;
  /** Prize split by finishing place in percent (1st first). Absent on older tables = legacy default (70/30 from 4 entrants). */
  payoutSplits?: number[];
  /** ISO time a scheduled tournament auto-starts. */
  startsAt?: string;
  /** Set on the tables of a multi-table tournament. */
  mttId?: string;
  mttTableNo?: number;
  status: PokerTableStatus;
  stage: PokerGameStage;
  pot: number;
  winnersSummary?: string;
  createdAt: string;
}

export type PokerMttStatus = 'registering' | 'running' | 'finished' | 'cancelled';

export interface PokerMttPlayer {
  userId: string;
  username: string;
  avatarUrl?: string;
  /** Chips (running tournaments); the starting stack before it starts. */
  stack: number;
  tableId?: string;
  tableNo?: number;
  eliminated: boolean;
  place?: number;
}

export interface PokerMttTableInfo {
  id: string;
  tableNo: number;
  players: number;
  chips: number;
  stage: PokerGameStage;
  handNumber: number;
}

export interface PokerMttSummary {
  id: string;
  shareCode: string;
  name: string;
  createdByUserId: string;
  createdByUsername: string;
  buyIn: number;
  startingStack: number;
  guaranteedPrize: number;
  hostFundedPrize: boolean;
  /** User-hosted buy-in: entry fees are paid to the host when the tournament starts (the host funds the prize pot). */
  hostEarnsFees?: boolean;
  /** Admin freeroll entry requirements: total deposits, and wagering within the last N hours. */
  reqMinDepositUsd?: number;
  reqMinWagerUsd?: number;
  reqWagerWindowHours?: number;
  prizePool: number;
  blindIntervalMinutes: number;
  blindLevel: number;
  smallBlind: number;
  bigBlind: number;
  maxPlayers: number;
  registeredCount: number;
  aliveCount: number;
  tablesCount: number;
  payoutSplits?: number[];
  status: PokerMttStatus;
  isPasscodeProtected: boolean;
  startsAt?: string;
  startedAt?: string;
  /** ISO time the blinds go up next (running only). */
  nextLevelAt?: string;
  createdAt: string;
  winnersSummary?: string;
  payouts?: PokerTournamentPayout[];
}

export interface PokerMttDetail extends PokerMttSummary {
  players: PokerMttPlayer[];
  tables: PokerMttTableInfo[];
  /** Where the viewer is playing right now (follow this when it changes). */
  myTableId: string | null;
  myPlace: number | null;
  amRegistered: boolean;
}

export interface PokerTableDetail extends PokerTableSummary {
  seats: PokerSeatPublic[];
  communityCards: PokerCard[];
  currentTurnSeat: number | null;
  turnDeadlineMs: number | null;
  minRaiseTo: number;
  highestBet: number;
  handNumber: number;
  actionLog: string[];
  registeredUserIds: string[];
  payouts?: PokerTournamentPayout[];
}
