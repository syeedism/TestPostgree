import { CHAIN_LABELS, coinAllowedOnChain, isAddressForChain, normalizeChain, txNetworkTagFor, withdrawOptionsFrom, type ChainCode } from './chainAddress.ts';
import { isStablecoin } from '../src/lib/chains.ts';
import { getCoinPrices, getCoinUsdPrice } from './coinPrices.ts';
import { compactWagerLedger, compactWagerLedgerIfLarge, wagerLedgerTotalUsd } from './wagerLedgerCore.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { CHAT_GAMES, validateChatGame } from './chatGamesCore.ts';
import { chatCommandReply, isPersonalCommand, parseChatCommand, personalCommandReply, topChatters, type PublicChatCommand } from './chatCommandsCore.ts';
import { loadChatDuels, onDuelMoney, openDuelsSummary, registerChatDuelRoutes } from './chatDuels.ts';
import { cancelChatGame, createChatGame, joinChatGame, listChatGames } from './chatGames.ts';
import { hasConnectorKey, isConnectorAllowed } from './connectorAccess.ts';
import { avatarLink, createRateLimiter, lookupAvatar, packJson } from './slimPayload.ts';
import { parseBetLookupInput, publicBetView, rangeForPrefix, uniqueMatches } from './betLookupCore.ts';
import { recordUserDevice, recordUserIp } from './userIpLog.ts';
import { clientIp } from './clientIp.ts';
import { analyzeMultiAccount, sweepMultiAccounts } from './multiAccount.ts';
import crypto from 'node:crypto';
import { STEPWISE_BY_KIT_ID, SINGLE_SHOT_BY_KIT_ID } from '../src/lib/originalsSingleShot.ts';
import {
  isPromoInternalTarget,
  normalizePromoUrl,
  sanitizePromoTarget,
} from '../src/lib/promoLinks.ts';
import type { AureliaRisk } from '../src/lib/aureliaKeno.ts';
import { getVipTier, isVipTierId, resolveVipStatus, VIP_TIERS } from '../src/lib/vip.ts';
import {
  formatMultiplier,
  gameDisplayName,
  HIGH_ROLLER_MIN_BET_USD,
  isHighRollerBet,
  isLuckyWinBet,
  LUCKY_WIN_MIN_MULTIPLIER,
  shortBetId,
  type SharedBetMeta,
} from '../src/lib/betDisplay.ts';
import express from 'express';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import QRCode from 'qrcode';
import {
  DEFAULT_USDT_DEPOSIT_ADDRESS,
  generateBase32Secret,
  generateClientSeed,
  generateDepositAddresses,
  generateRecoveryCodes,
  generateServerSeed,
  decryptKycDocument,
  hashPassword,
  passwordResetTokenMatches,
  sha256Hex,
  signPasswordResetToken,
  signSessionToken,
  verifyPasswordResetToken,
  verifyPassword,
  verifySessionToken,
  verifyTotpCode,
} from './cryptoUtils.ts';
import { adminAuth, verifyFirebaseGoogleToken } from './firebaseAdmin.ts';
import {
  getDetailedEmailProviderStatus,
  getEmailProviderStatus,
  getPasswordResetAppUrl,
  sendBannerPromoEmail,
  sendDepositRejectedEmail,
  sendDepositRequestedEmail,
  sendPasswordResetEmail,
  sendPromotionEmailBroadcast,
  sendTestEmail,
  sendWithdrawApprovedEmail,
  sendWithdrawRejectedEmail,
  sendWithdrawRequestedEmail,
} from './emailService.ts';
import {
  clearChatMessagesDb,
  createSessionDb,
  deleteBotDb,
  deleteCashCodeDb,
  deleteChatMessageDb,
  deleteDepositCurrencyDb,
  deletePromoBannerDb,
  deleteSessionByTokenDb,
  getSessionByTokenDb,
  getUserByIdDb,
  insertAdminLogDb,
  markSupportReadByAdminDb,
  markSupportReadByUserDb,
  revealBetsServerSeedDb,
  touchSessionDb,
  updateUserReferencesForProfileDb,
  upsertBetDb,
  upsertBotDb,
  upsertCashCodeDb,
  upsertChatMessageDb,
  getTopChattersDb,
  upsertCoinDropDb,
  upsertDepositCurrencyDb,
  upsertKycHashDb,
  getKycWithDocumentsDb,
  listKycDocumentUserIdsDb,
  upsertPromoBannerDb,
  upsertRainRoundDb,
  upsertSupportMessageDb,
  insertSupportMediaDb,
  getSupportMediaDb,
  upsertTransactionDb,
  getUserTransactionsDb,
  getWalletRequestsDb,
  getUserBetsDb,
  getBetsFeedDb,
  getBetByIdDb,
  findBetsByIdRangeDb,
  upsertTriviaDropDb,
  upsertUserDb,
  upsertWagerRaceDb,
} from '../src/db/repository.ts';
import {
  approveDepositTransaction,
  onDepositCredited,
  registerDepositExpectation,
  scanAllPendingDepositsOnchain,
  verifySinglePendingDepositOnchain,
} from './onchainVerifier.ts';
import { getAdminDevicePrefs, isPushConfigured, pushToAdmin, registerAdminDevice, sanitizePrefs, unregisterAdminDevice } from './adminPush.ts';
import { claimAppBonus, releaseAppBonus } from './appBonus.ts';
import { mountApiPort } from './apiPort.ts';
import { registerVipTransferRoutes } from './vipTransfers.ts';
import { STUDIO_GAME_IDS, registerStudioRoutes } from './studioApi.ts';
import { createOxOriginalsRouter } from './oxOriginals.ts';
import { createPolygonCasinoRouter } from './polygonCasino.ts';
import { createSportsbook, createSportsRouter } from './hdSports.ts';
import { hasActiveOxSession, loadOxSessions } from './oxSessions.ts';
import { createStudioLiveClient } from './studioLive.ts';
import { checkBetForChallenges, loadChallenges, registerChallengeRoutes, setChallengeDeps } from './challenges.ts';
import { depositToVault, listVault, VAULT_MAX_LOCK_MINUTES, VAULT_MIN_LOCK_MINUTES, withdrawFromVault } from './vault.ts';
import { claimVipReload, grantVipReloads, listRecentReloads, listReloadsForUser } from './vipReload.ts';
import { renderReferralBannerSvg } from './referralBanner.ts';
import { startPlayerCoinDrop } from './playerCoinDrop.ts';
import { getVipUpgradeSettings, grantedTierIndex, paidUpgradeTiers } from './vipUpgrade.ts';
import { registerAppReleaseRoutes } from './appRelease.ts';
import { registerUserNotificationRoutes } from './userNotifications.ts';
import { registerPlayerTimerRoutes } from './playerTimers.ts';
import { registerMaintenanceGameRoutes } from './maintenanceGames.ts';
import { registerGamePlayerRoutes } from './gamePlayers.ts';
import { addressStatus, decideAddress, registerKycAddressRoutes, saveAegtAddress } from './kycAddress.ts';
import { imageWarnings } from './imageCheck.ts';
import { aegtEnabled, aegtNote, aegtReasons, createAegtSession, recordAegt, startAegt } from './aegt.ts';
import { openCallback, parseAegt } from './aegtCore.ts';
import { hasBadge, isIncognito, loadSocial, noDepoRemovedByHand, registerSocialRoutes, tipIsPrivate, useSocialDb } from './social.ts';
import { chatModeratorIds, chatTimeoutMessage, isChatModerator, loadModerators, setModerator, registerModeratorRoutes, useModeratorDb } from './moderator.ts';
import { sanitizeUiTheme } from '../src/lib/uiTheme.ts';
import { loadAdminRain, registerAdminRainRoutes } from './adminRain.ts';
import { loadLoans, loanBlockReason, registerLoanRoutes, repayFromDeposit, setLoanDeps } from './loans.ts';
import { loadPersonalEmails, registerPersonalEmailRoutes } from './personalEmails.ts';
import { depositLimitBlock, loadPlayerLimits, playLimitBlock, recordBetForLimits, recordDepositForLimits, registerPlayerLimitRoutes } from './playerLimits.ts';
import { hasMaintenancePass, letBadgesThroughMaintenance, loadMaintenancePasses, registerMaintenancePassRoutes } from './maintenancePass.ts';
import { isChatDnd, loadChatDnd, registerChatDndRoutes } from './chatDnd.ts';
import { loadRainJoinRules, recordChatActivity, registerRainJoinRuleRoutes } from './rainJoinRules.ts';
import { loadStreamGrants, registerLiveStreamRoutes, setStreamPermission, streamerIds } from './liveStreams.ts';
import { cancelError, decisionError } from './withdrawalFlow.ts';
import { registerMyGamesRoutes } from './myGames.ts';
import { expireRainBypasses, setRainBypass } from './rainBypass.ts';
import { bonusCap } from './bonusCap.ts';
import { payoutWords, registerAutoWithdraw } from './autoWithdraw.ts';
import { registerTelegramRoutes } from './telegramInbox.ts';
import { adminBotInternalKey, registerTelegramAdminRoutes } from './telegramAdminBot.ts';
import {
  cancelAdminAiAction,
  chatWithAdminAi,
  checkAdminAiRate,
  confirmAdminAiAction,
  getAdminAiBonusCap,
  isAdminAiConfigured,
  botMentionedIn,
  postBotChat,
  handleBotCall,
  handlePublicZypCall,
  publicZypQuestion,
  isAssistantHandle,
} from './adminAi.ts';
import { bep20AutoCoins, ensureUserHdAddress, getHdStatus, isHdWalletActive, runBnbScan, runHdScan, runHdSweep, watchBnbDeposits } from './hdWallet.ts';
import { activeAutoCoins, ensureChainAddress, getChainsStatus, runChainsScan, runChainsSweep } from './hdChains.ts';
import {
  normalizeWalletType,
  playOriginalsDice,
  playOriginalsSingleShot,
  playStudioLiveRound,
  playOriginalsBatch,
  startOriginalsRound,
  stepOriginalsRound,
  cashOutOriginalsRound,
  rotateServerSeed,
} from './gamesEngine.ts';
import {
  createLudoMatch,
  executeLudoMoveForActor,
  executeLudoRollForActor,
  forfeitLudoMatch,
  getActiveLudoMatchForUser,
  getLudoMatchById,
  joinLudoMatch,
  leaveLudoMatch,
  listLudoLobbySummaries,
  sanitizeLudoMatchForClient,
} from './ludoEngine.ts';
import {
  adminCloseFuturesPosition,
  closeFuturesPosition,
  getFuturesAdminOverview,
  getFuturesStateForUser,
  openFuturesPosition,
  sanitizePositionForClient,
  updateFuturesTpSl,
} from './futuresEngine.ts';
import {
  createUserCashCode,
  getUserCashCodeLimits,
  refundUserCashCode,
  sweepExpiredUserCashCodes,
  userCodeToClient,
} from './userCashCodes.ts';
import { getPlayerTipLimits, sendPlayerTip } from './playerTips.ts';
import { attachReferral, claimAffiliate, ensureAffiliateCode, getAffiliateStatus, setAffiliateCode } from './affiliate.ts';
import { claimRakeback, getRakebackStatus } from './rakeback.ts';
import {
  adminDeletePokerTable,
  createPokerTableForUser,
  findPokerTable,
  getPublicPokerTableDetail,
  joinPokerCashTable,
  leavePokerCashTable,
  listPokerTableSummaries,
  performPokerAction,
  registerForPokerTournament,
  startPokerTournamentNow,
  unregisterFromPokerTournament,
} from './pokerEngine.ts';
import { findMtt, listMttSummaries, getMttDetail, createMtt, registerMtt, unregisterMtt, startMttNow, cancelMtt, addMttPlayer } from './pokerMtt.ts';
import {
  applyWagerProgression,
  broadcastBet,
  onBetBroadcast,
  broadcastChatCleared,
  broadcastChatMessage,
  broadcastChatPin,
  broadcastChatRemoved,
  broadcastDepositCurrencies,
  broadcastOnlineCount,
  broadcastProfileUpdated,
  broadcastPromoBanners,
  broadcastRainState,
  broadcastWagerRaces,
  closeRainRound,
  closeTriviaDrop,
  closeWagerRainRound,
  createCoinDrop,
  createTriviaDrop,
  getOnlineUserCount,
  getWagerRaceSummaries,
  joinCoinDropForUser,
  sanitizeCoinDropForClient,
  joinRainAsRandomBotForAdmin,
  joinRainForBot,
  joinRainForUser,
  joinWagerRainForUser,
  notifyAdminTransactionRequest,
  notifyAdminWalletQueueChanged,
  notifyUserTransactionEvent,
  notifyUserWalletUpdated,
  notifySocial,
  broadcastEvent,
  postBotChatMessage,
  reconcileSchedulersNow,
  sendSupportMessageWs,
  settleCoinDrop,
  settleWagerRace,
  startRainRound,
  startWagerRace,
  startWagerRainRound,
  submitTriviaAnswerForUser,
} from './rainEngine.ts';
import {
  ADMIN_EMAIL,
  DEFAULT_GAME_HOUSE_EDGES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_USDT_BEP20_ID,
  DEFAULT_USDT_ERC20_ID,
  SERVER_BOOT_ID,
  addWalletWagerRequirement,
  getBonusTransferCapUsd,
  createUserRecord,
  currencyToUsd,
  ensureDbLoaded,
  ensureDefaultDepositCurrencies,
  getPinnedChatMessage,
  getUsdValue,
  markAdminSyncNeeded,
  persistPlatformStateNow,
  isDbLoaded,
  pickRandomBotAvatar,
  recordTransaction,
  roundCrypto,
  sanitizeGameHouseEdges,
  sanitizeSiteSettings,
  sanitizeTriviaForClient,
  sanitizeUserForClient,
  saveNow,
  store,
  usdToCurrency,
} from './store.ts';
import type {
  AdminAuditLog,
  BetRecord,
  BotUserRecord,
  CashCodeClaim,
  CashCodeRecord,
  ChatMessage,
  CoinDropRecord,
  ColorGameChoice,
  Currency,
  DepositCurrencyConfig,
  GameHouseEdges,
  GameType,
  PokerActionType,
  PokerTableKind,
  PokerTableVariant,
  KenoRisk,
  KycStatus,
  PromoBannerConfig,
  RainRound,
  RainType,
  SupportMessage,
  TowerDifficulty,
  TransactionRecord,
  TransactionStatus,
  TriviaDropRecord,
  UsdtNetwork,
  UserRecord,
  UserWagerMilestone,
  WagerLedgerEntry,
  WagerRaceRecord,
  WalletType,
} from './types.ts';

interface AuthedRequest extends Request {
  authUser?: UserRecord;
  sessionToken?: string;
}

const SESSION_COOKIE_NAME = 'valence_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PENDING_2FA_TTL_MS = 5 * 60 * 1000;

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function extractSessionToken(req: Request): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.toLowerCase().includes('https')) return true;
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs = SESSION_TTL_MS): void {
  const secure = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
  });
}

async function issueSessionForUser(
  req: Request,
  res: Response,
  user: UserRecord,
  stage: 'full' | 'pending_2fa'
): Promise<string> {
  const isVerifiedAdmin =
    Boolean(user.isAdmin) &&
    user.email.toLowerCase() === ADMIN_EMAIL &&
    user.authMethod === 'google';
  const ttlMs = stage === 'pending_2fa' ? PENDING_2FA_TTL_MS : SESSION_TTL_MS;
  const token = signSessionToken(
    {
      userId: user.id,
      email: user.email,
      authMethod: user.authMethod,
      isAdmin: isVerifiedAdmin,
      stage,
    },
    ttlMs
  );
  await createSessionDb({
    id: `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    rawToken: token,
    userId: user.id,
    email: user.email,
    authMethod: user.authMethod,
    isAdmin: isVerifiedAdmin,
    stage,
    expiresAtMs: Date.now() + ttlMs,
  });
  {
    const raw = req as unknown as { headers?: Record<string, unknown>; ip?: string };
    recordUserIp(user.id, clientIp(raw), raw.headers?.['user-agent'] as string | undefined, raw.headers?.['cf-ipcountry']);
    recordUserDevice(user.id, raw.headers?.['x-device-id']);
  }
  if (stage === 'full') {
    setSessionCookie(req, res, token, ttlMs);
  }
  return token;
}

// Loans: every credited deposit first pays down an unpaid loan.
onDepositCredited((user, creditedUsd) => {
  repayFromDeposit(user, creditedUsd);
  recordDepositForLimits(user.id, creditedUsd);
});

// Self-service limits: every settled bet counts toward the player's loss limit.
onBetBroadcast((bet) => recordBetForLimits(bet));
// Chat duel stakes and payouts count toward loss limits like any other main-wallet bet.
onDuelMoney((userId, deltaUsd) =>
  recordBetForLimits({ userId, betUsd: deltaUsd < 0 ? -deltaUsd : 0, payoutUsd: deltaUsd > 0 ? deltaUsd : 0, createdAt: Date.now(), walletType: 'main' })
);

async function appendAdminLog(params: {
  adminEmail: string;
  action: string;
  targetUserId?: string;
  targetUsername?: string;
  reason: string;
}): Promise<AdminAuditLog> {
  const entry: AdminAuditLog = {
    id: `adm_${crypto.randomUUID().slice(0, 12)}`,
    adminEmail: params.adminEmail,
    action: params.action,
    targetUserId: params.targetUserId,
    targetUsername: params.targetUsername,
    reason: params.reason,
    createdAt: Date.now(),
  };
  store.adminLogs.unshift(entry);
  if (store.adminLogs.length > 200) store.adminLogs.length = 200;
  await insertAdminLogDb(entry);
  return entry;
}

/** One-time bonus the first time a player links the Android app. Goes to the Bonus Wallet with a wager requirement. */
async function grantAppBonusIfEligible(user: UserRecord): Promise<{ amountUsdt: number; wagerRequiredUsd: number; wagerMult: number } | null> {
  const settings = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
  if (!settings.appBonusEnabled) return null;
  const amt = roundCrypto('USDT', Number(settings.appBonusUsdt) || 0);
  if (amt <= 0) return null;
  if (!(await claimAppBonus(user.id, amt))) return null;
  try {
    const mult = Math.max(0, Number(settings.appBonusWagerMult) || 0);
    const reqWager = Number((amt * mult).toFixed(4));
    user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amt);
    if (reqWager > 0) addWalletWagerRequirement(user, 'bonus', reqWager);
    const tx = recordTransaction(
      user.id,
      'airdrop',
      'USDT',
      amt,
      `Android App Bonus -> Bonus Wallet (+$${amt.toFixed(2)} USDT · ${mult}x wager $${reqWager.toFixed(2)})`,
      { walletType: 'bonus', status: 'approved' }
    );
    await upsertTransactionDb(tx);
    return { amountUsdt: amt, wagerRequiredUsd: reqWager, wagerMult: mult };
  } catch (e) {
    await releaseAppBonus(user.id);
    throw e;
  }
}

async function applyWelcomeBonusIfEnabled(user: UserRecord): Promise<void> {
  const settings = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
  if (!settings.welcomeBonusEnabled) return;
  const amt = roundCrypto('USDT', Number(settings.welcomeBonusUsdt) || 0);
  if (amt <= 0) return;

  const targetWallet = settings.welcomeBonusWallet === 'main' ? 'main' : 'bonus';
  const mult = targetWallet === 'bonus' ? Math.max(0, Number(settings.welcomeBonusWagerMult) || 0) : 0;
  const reqWager = Number((amt * mult).toFixed(4));

  if (targetWallet === 'bonus') {
    user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amt);
    if (reqWager > 0) {
      addWalletWagerRequirement(user, 'bonus', reqWager);
    }
  } else {
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amt);
  }

  const tx = recordTransaction(
    user.id,
    'airdrop',
    'USDT',
    amt,
    targetWallet === 'bonus'
      ? `Welcome Bonus -> Bonus Wallet (+$${amt.toFixed(2)} USDT · ${mult}x wager)`
      : `Welcome Bonus -> Main Wallet (+$${amt.toFixed(2)} USDT · 0x wager)`,
    { walletType: targetWallet, status: 'approved' }
  );
  await upsertTransactionDb(tx);
}

/**
 * A player's newest transactions. The in-memory list only holds the latest
 * 2,500 across ALL players, so read the player's own history from Postgres and
 * overlay in-memory rows (fresher status for pending items).
 */
/** Money movements are never pushed out of history by bets/payouts: they are fetched on their own. */
const PRIORITY_TX_TYPES: TransactionRecord['type'][] = [
  'deposit',
  'withdrawal',
  'swap',
  'admin_adjustment',
  'airdrop',
  'tip',
  'rain_unlock',
  'bonus_unlock',
];

async function getUserTransactionsForClient(userId: string, limit = 250): Promise<TransactionRecord[]> {
  const mem = store.transactions.filter((t) => t.userId === userId);
  if (!isDbLoaded()) return mem;
  // Retry transient database errors (dropped connections) so a hiccup never serves the short in-memory
  // list, which only holds the latest 2,500 rows across all players and would hide older withdrawals.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [priority, activity] = await Promise.all([
        getUserTransactionsDb(userId, 1500, PRIORITY_TX_TYPES),
        getUserTransactionsDb(userId, limit),
      ]);
      if (!priority || !activity) return mem;
      const merged = new Map<string, TransactionRecord>();
      for (const t of [...priority, ...activity]) merged.set(t.id, t);
      for (const t of mem) merged.set(t.id, t);
      return [...merged.values()].sort((a, b) => b.createdAt - a.createdAt);
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  console.error('[DB] user transaction history failed after retries, using memory:', lastErr);
  return mem;
}

function getSiteSettings() {
  return store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
}

function consumeTotpOrRecovery(user: UserRecord, code: string): boolean {
  const clean = (code || '').trim();
  if (!clean) return false;
  if (user.twoFactor.secret && verifyTotpCode(user.twoFactor.secret, clean)) {
    return true;
  }
  const hash = sha256Hex(clean.toUpperCase());
  const idx = user.twoFactor.recoveryCodeHashes.indexOf(hash);
  if (idx !== -1) {
    user.twoFactor.recoveryCodeHashes.splice(idx, 1);
    saveNow();
    return true;
  }
  return false;
}

const SUPPORT_IMAGE_MAX_BYTES = 1536 * 1024;

/** Validates a chat picture sent as a data URL (the client compresses it first). Checks type, magic bytes and size. */
function parseSupportImage(dataUrl: unknown): { buffer: Buffer; mimeType: string; base64: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const encoded = match[2];
  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.length === 0 || buffer.length > SUPPORT_IMAGE_MAX_BYTES) return null;
  const ok =
    (mimeType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8) ||
    (mimeType === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mimeType === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
  return ok ? { buffer, mimeType, base64: encoded } : null;
}

const SUPPORT_FILE_MAX_BYTES = 3 * 1024 * 1024;
const SUPPORT_FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
};

/**
 * Validates a document sent in personal chat: { name, dataUrl }. Only a short allow-list of types, 3 MB max.
 * The file name travels inside mediaMime as "type;name=<encoded>" so no database column is needed.
 */
function parseSupportFile(raw: unknown): { buffer: Buffer; mimeTag: string; base64: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, dataUrl } = raw as { name?: unknown; dataUrl?: unknown };
  if (typeof name !== 'string' || typeof dataUrl !== 'string') return null;
  const ext = (name.split('.').pop() || '').toLowerCase();
  const mime = SUPPORT_FILE_TYPES[ext];
  if (!mime) return null;
  const m = /^data:[^;,]*;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return null;
  const buffer = Buffer.from(m[1], 'base64');
  if (buffer.length === 0 || buffer.length > SUPPORT_FILE_MAX_BYTES) return null;
  if (ext === 'pdf' && buffer.toString('ascii', 0, 4) !== '%PDF') return null;
  if ((ext === 'zip' || ext === 'docx' || ext === 'xlsx') && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) return null;
  const safeName = name.replace(/[^\w.\- ]+/g, '_').slice(0, 80) || `file.${ext}`;
  return { buffer, mimeTag: `${mime};name=${encodeURIComponent(safeName)}`, base64: m[1] };
}

/** Splits a stored mediaMime into its content type and (for documents) file name. */
function splitMediaMime(stored: string): { mime: string; name: string | null } {
  const [mime, rest] = stored.split(';name=');
  return { mime, name: rest ? decodeURIComponent(rest) : null };
}

function computeAgeYears(dobStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobStr);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dob = new Date(Date.UTC(year, month, day));
  if (
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month ||
    dob.getUTCDate() !== day
  ) {
    return null;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const mDiff = now.getUTCMonth() - month;
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < day)) {
    age--;
  }
  return age;
}

const RESERVED_USERNAMES = new Set(['admin', 'rainbot', 'system', 'valence', 'hourdrop']);
const SAFE_AVATAR_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_DATA_URL_LENGTH = 180_000;

function validateUsernameChoice(cleanUsername: string, excludeUserId?: string): string | null {
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
    return 'Username must be 3–20 alphanumeric or underscore characters.';
  }
  const lower = cleanUsername.toLowerCase();
  if (RESERVED_USERNAMES.has(lower) || isAssistantHandle(lower)) {
    return 'This username is reserved.';
  }
  const existingOwner = store.usernameIndex[lower];
  if (existingOwner && existingOwner !== excludeUserId) {
    return 'This username is already taken.';
  }
  if (Object.values(store.bots).some((b) => b.username.toLowerCase() === lower)) {
    return 'This username is already taken.';
  }
  return null;
}

export function createApiRouter() {
  const router = express.Router();

  // Express 4 does not catch rejected promises from async handlers, and Node 22 exits the process on
  // an unhandled rejection. Route every async handler failure (for example a dropped database
  // connection) to the error middleware below instead of crashing the whole server.
  const wrapAsync = (h: unknown): unknown => {
    if (typeof h !== 'function' || h.length >= 4) return Array.isArray(h) ? h.map(wrapAsync) : h;
    return (req: Request, res: Response, next: NextFunction) => {
      try {
        const out = (h as (a: Request, b: Response, c: NextFunction) => unknown)(req, res, next);
        if (out && typeof (out as Promise<unknown>).catch === 'function') {
          (out as Promise<unknown>).catch(next);
        }
      } catch (err) {
        next(err);
      }
    };
  };
  for (const verb of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    const original = (router[verb] as (...a: unknown[]) => unknown).bind(router);
    (router as unknown as Record<string, unknown>)[verb] = (path: unknown, ...handlers: unknown[]) =>
      original(path, ...handlers.map(wrapAsync));
  }

  router.use(async (req: Request, res: Response, next: NextFunction) => {
    try {
      await ensureDbLoaded();
      await loadMaintenancePasses();
      await loadChatDnd();
      await loadRainJoinRules();
      await loadModerators();
      await loadSocial();
      await loadAdminRain();
      await loadChallenges().catch((err) => console.error('[challenges] load failed:', err));
      await loadLoans();
      await loadPlayerLimits().catch((err) => console.error('[limits] load failed:', err));
      await loadPersonalEmails().catch((err) => console.error('[personal-emails] load failed:', err));
      await loadStreamGrants().catch((err) => console.error('[streams] permissions load failed:', err));
      await loadChatDuels().catch((err) => console.error('[duels] load failed:', err));
    } catch (err) {
      console.error('[DB] Failed to hydrate initial state:', err);
      res.status(503).json({ error: 'Database is initializing or unavailable. Please try again.' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      const p = req.path || '';
      const skipSync =
        p === '/chat/send' ||
        p === '/chat/share-bet' ||
        p.startsWith('/support/') ||
        p.startsWith('/admin/support/') ||
        p.startsWith('/admin/telegram/') ||
        p.startsWith('/telegram/') ||
        p.startsWith('/telegram-admin/') ||
        (p.startsWith('/admin/bots/') && p.endsWith('/chat')) ||
        p === '/admin/chat/notice' ||
        p.includes('/pin');
      if (!skipSync) {
        res.on('finish', () => {
          if (res.statusCode < 400) {
            markAdminSyncNeeded();
          }
        });
      }
    }
    next();
  });

  async function resolveUserFromToken(rawToken: string | null): Promise<{
    user: UserRecord;
    token: string;
    sessionId: string;
  } | null> {
    if (!rawToken) return null;
    const payload = verifySessionToken(rawToken);
    if (!payload || payload.stage !== 'full') return null;

    const dbSession = await getSessionByTokenDb(rawToken);
    if (!dbSession || dbSession.stage !== 'full') return null;

    let user = store.users[payload.userId];
    if (!user) {
      const fromDb = await getUserByIdDb(payload.userId);
      if (fromDb) {
        store.users[fromDb.id] = fromDb;
        store.emailIndex[fromDb.email.toLowerCase()] = fromDb.id;
        store.usernameIndex[fromDb.username.toLowerCase()] = fromDb.id;
        user = fromDb;
      }
    }
    if (!user) return null;
    return { user, token: rawToken, sessionId: dbSession.id };
  }

  async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    // The Telegram admin bot calls this server's own API from localhost with a private key derived from its token.
    const botKey = adminBotInternalKey();
    const raw = req as unknown as { headers: Record<string, string | string[] | undefined>; socket: { remoteAddress?: string } };
    const given = String(raw.headers['x-hd-admin-bot'] || '');
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(raw.socket.remoteAddress || '');
    if (botKey && local && given.length === botKey.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(botKey))) {
      const adminId = store.emailIndex[ADMIN_EMAIL];
      const adminUser = adminId ? store.users[adminId] : undefined;
      if (adminUser && adminUser.isAdmin) {
        req.authUser = adminUser;
        req.sessionToken = '';
        next();
        return;
      }
    }

    // The Claude admin connector (a separate service) acts as admin, only on the actions connectorAccess allows.
    if (hasConnectorKey(raw.headers['x-hd-connector'])) {
      const adminId = store.emailIndex[ADMIN_EMAIL];
      const adminUser = adminId ? store.users[adminId] : undefined;
      if (!adminUser?.isAdmin || !isConnectorAllowed(req.method, req.path)) {
        res.status(403).json({ error: 'This action is not available through the connector.' });
        return;
      }
      console.log(`[connector] ${req.method} ${req.path}`);
      req.authUser = adminUser;
      req.sessionToken = '';
      next();
      return;
    }

    try {
      const token = extractSessionToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      // The database can be briefly unavailable (restarting, recovering, a dropped connection). Retry with a growing wait
      // for a few seconds before giving up, so a short outage does not fail logins and long uploads.
      let resolved: Awaited<ReturnType<typeof resolveUserFromToken>> = null;
      for (let attempt = 0; ; attempt++) {
        try {
          resolved = await resolveUserFromToken(token);
          break;
        } catch (lookupErr) {
          if (attempt >= 5) throw lookupErr;
          console.warn(`[auth] session lookup failed (try ${attempt + 1}/6), retrying:`, lookupErr instanceof Error ? lookupErr.message : lookupErr);
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }
      if (!resolved) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      void touchSessionDb(resolved.sessionId);
      {
        const rawReq = req as unknown as { headers: Record<string, string | string[] | undefined>; ip?: string };
        const ua = rawReq.headers['user-agent'];
        recordUserIp(resolved.user.id, clientIp(rawReq), Array.isArray(ua) ? ua[0] : ua, rawReq.headers['cf-ipcountry']);
        recordUserDevice(resolved.user.id, rawReq.headers['x-device-id']);
      }
      resolved.user.lastActiveAt = Date.now();
      req.authUser = resolved.user;
      req.sessionToken = resolved.token;
      await ensureUserHdAddress(resolved.user).catch(() => null);
      next();
    } catch (err) {
      console.error('[auth] verification failed:', err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : err);
      res.status(500).json({ error: 'Authentication verification failed.' });
    }
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
    void requireAuth(req, res, () => {
      const user = req.authUser;
      if (
        !user ||
        !user.isAdmin ||
        user.email.toLowerCase() !== ADMIN_EMAIL ||
        user.authMethod !== 'google'
      ) {
        res.status(403).json({ error: 'Administrator privileges required.' });
        return;
      }
      next();
    });
  }

  registerVipTransferRoutes(router, requireAuth, requireAdmin);
  registerAppReleaseRoutes(router, requireAdmin);
  registerUserNotificationRoutes(router, requireAuth);

  registerAutoWithdraw(router, requireAdmin, (adminEmail, action, reason) => appendAdminLog({ adminEmail, action, reason }), {
    onChanged: (tx) => {
      notifyUserWalletUpdated(tx.userId);
      notifyAdminWalletQueueChanged();
    },
    onPaid: async (tx) => {
      const target = store.users[tx.userId];
      if (!target || tx.status !== 'pending') return;
      const amount = Math.abs(tx.amount);
      const { coin, words } = payoutWords(tx);
      tx.status = 'approved';
      tx.reviewedAt = Date.now();
      tx.details = `${coin} (BEP20) withdrawal paid: ${words} to ${tx.address?.slice(0, 10)}...${tx.address?.slice(-6)} · TX ${tx.txHash?.slice(0, 12)}`;
      saveNow();
      await upsertTransactionDb(tx);
      await appendAdminLog({ adminEmail: 'system', action: 'AUTO_APPROVE_WITHDRAWAL', targetUserId: target.id, targetUsername: target.username, reason: `${words} (BEP20) TX ${tx.txHash}` });
      notifyUserWalletUpdated(target.id);
      notifyAdminWalletQueueChanged();
      notifyUserTransactionEvent(target.id, {
        id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
        txId: tx.id,
        type: 'withdrawal',
        status: 'approved',
        amount,
        network: tx.network,
        address: tx.address,
        txHash: tx.txHash,
        message: coin === 'USDT' ? `Withdrawal sent: ${amount.toFixed(2)} USDT (BEP20).` : `Withdrawal sent: ${words} on BNB Smart Chain.`,
        createdAt: Date.now(),
      });
      void sendWithdrawApprovedEmail(target, tx);
      pushToAdmin('approvals', 'Auto withdrawal sent', `${target.username}: ${coin === 'USDT' ? `${amount.toFixed(2)} USDT` : words}`, { screen: 'requests' });
    },
  });

  // Switch off timed rain bypasses once their time is over.
  setInterval(() => {
    for (const u of expireRainBypasses(Object.values(store.users), Date.now())) {
      saveNow();
      void upsertUserDb(u).catch((e) => console.error('[rain-bypass] save failed:', (e as Error)?.message));
      void appendAdminLog({
        adminEmail: 'system',
        action: 'DISABLE_RAIN_BYPASS',
        targetUserId: u.id,
        targetUsername: u.username,
        reason: 'Timer ended',
      }).catch((e) => console.error('[rain-bypass] log failed:', (e as Error)?.message));
      notifyUserWalletUpdated(u.id);
    }
  }, 5_000).unref();
  registerPlayerTimerRoutes(router, requireAuth, requireAdmin, (id) => store.users[id], (adminEmail, action, user, reason) =>
    appendAdminLog({ adminEmail, action, targetUserId: user.id, targetUsername: user.username, reason })
  );
  registerLiveStreamRoutes(router, requireAuth, requireAdmin, (adminEmail, action, user, reason) =>
    appendAdminLog({ adminEmail, action, targetUserId: user.id, targetUsername: user.username, reason })
  );
  registerMaintenanceGameRoutes(router, requireAuth);
  registerGamePlayerRoutes(router);
  const supportDeskView = (u: UserRecord) => {
    const txs = store.transactions.filter((t) => t.userId === u.id);
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      joinedAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
      suspended: u.suspended,
      suspensionReason: u.suspensionReason ?? '',
      vipTier: resolveVipStatus(u.wagerCompletedUsd, u.vipBadgeOverride).tier?.id ?? null,
      kyc: u.kyc.status,
      kycReason: u.kyc.rejectionReason ?? '',
      mainUsdt: u.balances.USDT || 0,
      bonusUsdt: u.bonusBalanceUsdt || 0,
      rainUsdt: u.rainBalanceUsdt || 0,
      depositedUsd: u.totalDepositedUsd || 0,
      withdrawnUsd: txs.filter((t) => t.type === 'withdrawal' && t.status === 'approved').reduce((n, t) => n + Math.abs(t.usdValue || t.amount || 0), 0),
      wagerUsd: u.wagerCompletedUsd || 0,
      bonusWagerLeftUsd: u.bonusWagerRemainingUsd || 0,
      rainWagerLeftUsd: u.rainWagerRemainingUsd || 0,
      transactions: txs.sort((a, b) => b.createdAt - a.createdAt).slice(0, 20)
        .map((t) => ({ id: t.id, type: t.type, amount: t.amount, currency: t.currency, status: t.status || 'approved', createdAt: t.createdAt })),
    };
  };
  useModeratorDb(() => (isPostgresConfigured() ? createPool() : null));
  registerModeratorRoutes(router, {
    requireAuth,
    requireAdmin,
    findUser: (id) => store.users[id],
    isSupport: (id) => hasBadge(id, 'support'),
    playerDetail: (u) => supportDeskView(u),
    chat: () => store.chatMessages,
    pinnedId: () => store.pinnedChatMessageId,
    support: () => store.supportMessages || [],
    deleteMessage: async (id) => {
      store.chatMessages = store.chatMessages.filter((m) => m.id !== id);
      if (store.pinnedChatMessageId === id) store.pinnedChatMessageId = null;
      saveNow();
      await deleteChatMessageDb(id);
      await persistPlatformStateNow();
      broadcastChatRemoved(id, getPinnedChatMessage());
    },
    pinMessage: async (id) => {
      store.pinnedChatMessageId = id;
      saveNow();
      await persistPlatformStateNow();
      broadcastChatPin(getPinnedChatMessage());
    },
    reply: async (moderator, target, text) => {
      for (const m of store.supportMessages || []) {
        if (m.userId === target.id && m.senderRole === 'user') m.readByAdmin = true;
      }
      const msg: SupportMessage = {
        id: `sup_${crypto.randomUUID().slice(0, 12)}`,
        userId: target.id,
        username: target.username,
        avatarUrl: target.avatarUrl,
        senderRole: 'admin',
        senderName: `Support (${moderator.username})`,
        text,
        readByAdmin: true,
        readByUser: false,
        createdAt: Date.now(),
      };
      store.supportMessages.push(msg);
      if (store.supportMessages.length > 1500) store.supportMessages.splice(0, store.supportMessages.length - 1500);
      saveNow();
      await markSupportReadByAdminDb(target.id);
      await upsertSupportMessageDb(msg);
      sendSupportMessageWs(target.id, msg);
    },
    markRead: async (userId) => {
      for (const m of store.supportMessages || []) {
        if (m.userId === userId && m.senderRole === 'user') m.readByAdmin = true;
      }
      saveNow();
      await markSupportReadByAdminDb(userId);
    },
    log: async (actor, action, target, reason) => {
      await appendAdminLog({ adminEmail: actor.email, action, targetUserId: target.id, targetUsername: target.username, reason });
    },
  });
  registerChatDndRoutes(router, requireAuth);
  registerMaintenancePassRoutes(router, requireAdmin, (id) => store.users[id], async (admin, target, enabled) => {
    await appendAdminLog({ adminEmail: admin.email, action: enabled ? 'MAINTENANCE PASS ON' : 'MAINTENANCE PASS OFF', targetUserId: target.id, targetUsername: target.username, reason: 'Set by admin' });
  });
  startAegt(async ({ userId, level, docKey }, pass, line, why) => {
    const user = store.users[userId];
    if (!user) return;
    if (level === 'level_3') {
      if (user.kyc.status !== 'verified' || !(await decideAddress(userId, Number(docKey), pass, why))) return;
      await appendAdminLog({ adminEmail: 'AEGT auto-check', action: `KYC ADDRESS -> ${pass ? 'VERIFIED' : 'REJECTED'}`, targetUserId: user.id, targetUsername: user.username, reason: line.slice(0, 200) });
      saveNow();
      pushToAdmin('kyc', `Address ${pass ? 'approved' : 'rejected'} by AEGT`, `${user.username}, Level 2.`, { screen: 'users' });
      return;
    }
    // Only the very submission AEGT saw, and only while it is still waiting.
    if (user.kyc.status !== 'pending' || `${user.kyc.documentHash}:${user.kyc.submittedAt}` !== docKey) return;
    user.kyc.status = pass ? 'verified' : 'rejected';
    user.kyc.verifiedAt = pass ? Date.now() : undefined;
    user.kyc.rejectionReason = pass ? undefined : why;
    await appendAdminLog({ adminEmail: 'AEGT auto-check', action: `KYC -> ${pass ? 'VERIFIED' : 'REJECTED'}`, targetUserId: user.id, targetUsername: user.username, reason: line.slice(0, 200) });
    saveNow();
    await upsertUserDb(user);
    pushToAdmin('kyc', `KYC ${pass ? 'approved' : 'rejected'} by AEGT`, `${user.username}, Level 1.`, { screen: 'users' });
  });
  registerKycAddressRoutes(router, {
    requireAuth,
    requireAdmin,
    onReviewed: async (admin, target, status, reason) => {
      await appendAdminLog({ adminEmail: admin.email, action: `KYC ADDRESS -> ${status.toUpperCase()}`, targetUserId: target.id, targetUsername: target.username, reason: reason ?? 'Proof of address checked' });
      saveNow();
    },
  });
  registerTelegramRoutes(router, requireAdmin);
  registerTelegramAdminRoutes(router);
  // Challenges: first players to hit a set multiplier on a game win a prize.
  setChallengeDeps({
    log: async (admin, action, target, reason) =>
      appendAdminLog({ adminEmail: admin?.email ?? 'Challenges (automatic)', action, targetUserId: target?.id, targetUsername: target?.username, reason }),
    hideName: (userId) => isIncognito(userId),
  });
  onBetBroadcast((bet) => checkBetForChallenges(bet));
  registerChallengeRoutes(router, { requireAdmin });
  // Every newer studio slot, played by the studio's live engine from this site's seeds
  const studioLive = createStudioLiveClient({
    baseUrl: process.env.STUDIO_ENGINE_URL || process.env.STUDIO_ORIGIN,
    nativeIds: STUDIO_GAME_IDS,
    secret: process.env.STUDIO_ENGINE_SECRET,
  });
  registerStudioRoutes(router, {
    requireAuth,
    liveCatalog: () => studioLive.catalog(),
    playLive: async (user, game, betAmount, wallet) => {
      const result = await playStudioLiveRound(user, game, betAmount, wallet, studioLive.evaluate);
      if (wallet === 'main') broadcastBet(result.bet);
      return result;
    },
    resolveUser: async (token) => (await resolveUserFromToken(token))?.user ?? null,
    play: async (user, gameId, betAmount, params) => {
      const result = await playOriginalsSingleShot(user, gameId, betAmount, params, 'main');
      broadcastBet(result.bet);
      return result;
    },
  });

  // Ox Originals in the floating game window: same wallet, seeds and bet records as HourDrop's own originals
  void loadOxSessions().catch(() => undefined);
  router.use(
    '/originals',
    createOxOriginalsRouter({
      requireAuth: requireAuth as unknown as RequestHandler,
      broadcastBet,
      sanitizeUser: sanitizeUserForClient,
    })
  );

  // Polygon Casinos: the provider's casino lobby and sportsbook, played from the USDT Main Wallet (off until keys are set)
  router.use(
    '/polygon',
    createPolygonCasinoRouter({
      requireAuth: requireAuth as unknown as RequestHandler,
      requireAdmin: requireAdmin as unknown as RequestHandler,
      broadcastBet,
      sanitizeUser: sanitizeUserForClient,
      findUser: async (id) => {
        const cached = store.users[id];
        if (cached) return cached;
        const fromDb = await getUserByIdDb(id);
        if (!fromDb) return null;
        store.users[fromDb.id] = fromDb;
        store.emailIndex[fromDb.email.toLowerCase()] = fromDb.id;
        store.usernameIndex[fromDb.username.toLowerCase()] = fromDb.id;
        return fromDb;
      },
    })
  );

  // HourDrop Sportsbook: our own simple sportsbook (practice credits until the admin switches real money on)
  {
    const findSportsUser = async (id: string) => {
      const cached = store.users[id];
      if (cached) return cached;
      const fromDb = await getUserByIdDb(id);
      if (!fromDb) return null;
      store.users[fromDb.id] = fromDb;
      store.emailIndex[fromDb.email.toLowerCase()] = fromDb.id;
      store.usernameIndex[fromDb.username.toLowerCase()] = fromDb.id;
      return fromDb;
    };
    const sportsbook = createSportsbook({
      findUser: findSportsUser,
      broadcastBet,
      log: (entry) => void appendAdminLog(entry).catch((err) => console.error('[sports] admin log failed:', err)),
      notify: (userId, title, message) => {
        const at = Date.now();
        const id = `ntf_sports_${at.toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
        notifyUserTransactionEvent(userId, { id, txId: id, type: 'admin', status: 'approved', amount: 0, title, message, createdAt: at });
      },
    });
    sportsbook.startSettler();
    router.use(
      '/sports',
      createSportsRouter(sportsbook, {
        requireAuth: requireAuth as unknown as RequestHandler,
        requireAdmin: requireAdmin as unknown as RequestHandler,
        sanitizeUser: sanitizeUserForClient,
      })
    );
  }

  // Generous for shared mobile networks, but stops one address from flooding the heaviest endpoint.
  const allowBootstrap = createRateLimiter(30, 2);
  const sendSlimJson = async (req: Request, res: Response, data: unknown) => {
    const { body, encoding } = await packJson(data, req.headers['accept-encoding']);
    res.set({ 'Content-Type': 'application/json; charset=utf-8', Vary: 'Accept-Encoding', 'Cache-Control': 'no-store' });
    if (encoding) res.set('Content-Encoding', encoding);
    res.send(body);
  };

  function* storedAvatars() {
    for (const u of Object.values(store.users)) yield u.avatarUrl;
    for (const b of Object.values(store.bots || {})) yield b.avatarUrl;
    for (const m of store.chatMessages) yield m.avatarUrl;
    for (const b of store.bets) yield b.avatarUrl;
  }

  router.get('/avatar/:id', (req: Request, res: Response) => {
    const hit = lookupAvatar(String(req.params.id), storedAvatars);
    if (!hit) {
      res.status(404).end();
      return;
    }
    res.set({ 'Content-Type': hit.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.send(hit.body);
  });

  router.get('/bootstrap', async (req: AuthedRequest, res: Response) => {
    const clientKey = String(
      req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.ip
    ).trim();
    if (!allowBootstrap(clientKey)) {
      res.set('Retry-After', '10').status(429).json({ error: 'Too many requests. Please wait a few seconds.' });
      return;
    }
    reconcileSchedulersNow();
    const token = extractSessionToken(req);
    let currentUser: ReturnType<typeof sanitizeUserForClient> | null = null;
    try {
      const resolved = await resolveUserFromToken(token);
      if (resolved) {
        void touchSessionDb(resolved.sessionId);
        currentUser = sanitizeUserForClient(resolved.user);
      }
    } catch {
      // Ignore transient bootstrap auth lookup errors
    }
    let activeLudoMatch = null;
    if (currentUser?.id) {
      const m = getActiveLudoMatchForUser(currentUser.id);
      if (m) activeLudoMatch = sanitizeLudoMatchForClient(m);
    }
    await sendSlimJson(req, res, {
      user: currentUser,
      rainConfig: store.rainConfig,
      siteSettings: getSiteSettings(),
      promoBanners: store.promoBanners,
      depositCurrencies: store.depositCurrencies,
      currentRainRound: store.currentRainRound,
      nextRainAt: store.nextRainAt,
      rainHistory: store.rainHistory.slice(0, 10),
      currentWagerRainRound: store.currentWagerRainRound,
      nextWagerRainAt: store.nextWagerRainAt,
      wagerRainHistory: store.wagerRainHistory.slice(0, 10),
      coinDrops: (store.coinDrops || []).slice(0, 15).map((d) => sanitizeCoinDropForClient(d, currentUser?.id)),
      triviaDrops: (store.triviaDrops || []).slice(0, 15).map(sanitizeTriviaForClient),
      wagerRaces: getWagerRaceSummaries(),
      ludoLobbies: listLudoLobbySummaries(),
      activeLudoMatch,
      chatMessages: store.chatMessages.slice(-80),
      pinnedChatMessage: getPinnedChatMessage(),
      recentBets: store.bets.slice(0, 40),
      onlineCount: getOnlineUserCount(),
      serverBootId: SERVER_BOOT_ID,
      serverStats: {
        userCount: Object.keys(store.users).length,
        bannerCount: store.promoBanners.length,
        botCount: Object.keys(store.bots || {}).length,
      },
    });
  });

  // =======================
  // AUTHENTICATION
  // =======================
  async function findOrRestoreFirebaseUser(params: {
    uid: string;
    email: string;
    authMethod: 'local' | 'google';
    displayName?: string;
    isAdmin: boolean;
    passwordHashIfLocal?: string;
    referralCode?: string;
  }): Promise<UserRecord> {
    const cleanEmail = params.email.trim().toLowerCase();
    const existingId = store.emailIndex[cleanEmail];
    let user = existingId ? store.users[existingId] : undefined;

    if (user) {
      user.firebaseUid = params.uid;
      if (params.isAdmin) user.isAdmin = true;
      if (params.authMethod === 'google') user.authMethod = 'google';
      if (params.passwordHashIfLocal && !user.passwordHash) {
        user.passwordHash = params.passwordHashIfLocal;
      }
      user.lastActiveAt = Date.now();
      await upsertUserDb(user);
      return user;
    }

    const settings = getSiteSettings();
    if (!settings.registrationsOpen && !params.isAdmin) {
      throw new Error('New registrations are currently closed by Admin.');
    }

    const preferredRaw = (params.displayName || cleanEmail.split('@')[0] || 'player')
      .replace(/[^a-zA-Z0-9_]/g, '')
      .slice(0, 16);
    const baseName = preferredRaw || 'player';
    let candidate = baseName.length >= 3 ? baseName : `user_${baseName}`;
    let suffix = 1;
    while (validateUsernameChoice(candidate) !== null) {
      candidate = `${baseName.slice(0, 15)}${suffix++}`;
    }

    user = createUserRecord({
      username: candidate,
      email: cleanEmail,
      authMethod: params.authMethod,
      firebaseUid: params.uid,
      passwordHash: params.passwordHashIfLocal,
      isAdmin: params.isAdmin,
    });
    attachReferral(user, params.referralCode);
    ensureAffiliateCode(user);
    await applyWelcomeBonusIfEnabled(user);
    await upsertUserDb(user);
    return user;
  }

  router.get('/auth/check-username', (req: Request, res: Response) => {
    const raw = typeof req.query.username === 'string' ? req.query.username : '';
    const err = validateUsernameChoice(raw.trim());
    if (err) {
      res.json({ available: false, reason: err });
      return;
    }
    res.json({ available: true });
  });

  router.post('/auth/register', async (req: Request, res: Response) => {
    try {
      const settings = getSiteSettings();
      if (!settings.registrationsOpen) {
        res.status(403).json({ error: 'New account registrations are currently closed by Admin.' });
        return;
      }

      const { username, email, password, idToken, referralCode } = req.body as {
        referralCode?: string;
        username?: string;
        email?: string;
        password?: string;
        idToken?: string;
      };

      const cleanUsername = (username || '').trim();
      const cleanEmail = (email || '').trim().toLowerCase();

      const usernameErr = validateUsernameChoice(cleanUsername);
      if (usernameErr) {
        res.status(usernameErr.includes('taken') ? 409 : 400).json({ error: usernameErr });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (cleanEmail === ADMIN_EMAIL) {
        res.status(403).json({
          error: 'This email is reserved and must authenticate via verified Google Sign-In.',
        });
        return;
      }
      if (!password || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      let firebaseUid: string | undefined;
      if (idToken) {
        const decoded = await verifyFirebaseGoogleToken(idToken);
        const tokenEmail = (decoded.email || '').trim().toLowerCase();
        if (tokenEmail !== cleanEmail) {
          res.status(403).json({ error: 'Firebase token email mismatch.' });
          return;
        }
        firebaseUid = decoded.uid;
      }

      if (store.emailIndex[cleanEmail]) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const user = createUserRecord({
        username: cleanUsername,
        email: cleanEmail,
        authMethod: 'local',
        passwordHash: hashPassword(password),
        firebaseUid,
        isAdmin: false,
      });
      attachReferral(user, referralCode);
      ensureAffiliateCode(user);

      await applyWelcomeBonusIfEnabled(user);
      await upsertUserDb(user);

      const token = await issueSessionForUser(req, res, user, 'full');
      res.json({ token, user: sanitizeUserForClient(user) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed.';
      res.status(400).json({ error: msg });
    }
  });

  /** Google accounts may also have a password set from Profile, which lets them use email + password (e.g. in the app). */
  const canUsePassword = (u: UserRecord): boolean =>
    u.authMethod === 'local' ||
    (u.authMethod === 'google' && Boolean(u.passwordHash) && u.email.toLowerCase() !== ADMIN_EMAIL);

  router.post('/auth/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password, idToken } = req.body as {
        identifier?: string;
        password?: string;
        idToken?: string;
      };
      const cleanId = (identifier || '').trim().toLowerCase();
      if (!cleanId || !password) {
        res.status(400).json({ error: 'Credentials are required.' });
        return;
      }
      if (cleanId === ADMIN_EMAIL) {
        res.status(403).json({
          error: 'This account must sign in with Google.',
        });
        return;
      }

      let decodedUid: string | undefined;
      let decodedEmail: string | undefined;
      if (idToken) {
        try {
          const decoded = await verifyFirebaseGoogleToken(idToken);
          decodedUid = decoded.uid;
          decodedEmail = (decoded.email || '').trim().toLowerCase();
        } catch (err) {
          res.status(401).json({
            error: err instanceof Error ? err.message : 'Firebase authentication failed.',
          });
          return;
        }
      }

      const userId =
        store.emailIndex[cleanId] ||
        store.usernameIndex[cleanId] ||
        (decodedEmail ? store.emailIndex[decodedEmail] : undefined);
      let user = userId ? store.users[userId] : undefined;

      if (!user && idToken && decodedUid && decodedEmail) {
        user = await findOrRestoreFirebaseUser({
          uid: decodedUid,
          email: decodedEmail,
          authMethod: 'local',
          isAdmin: false,
          passwordHashIfLocal: hashPassword(password),
        });
      }

      if (!user || !canUsePassword(user)) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }

      let passwordVerified = false;
      if (user.passwordHash && verifyPassword(password, user.passwordHash)) {
        passwordVerified = true;
      } else if (decodedUid && decodedEmail && decodedEmail === user.email.toLowerCase() && user.firebaseUid === decodedUid) {
        user.passwordHash = hashPassword(password);
        user.firebaseUid = decodedUid;
        passwordVerified = true;
      }

      if (!passwordVerified) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }
      if (user.suspended) {
        res.status(403).json({
          error: `Account suspended${user.suspensionReason ? `: ${user.suspensionReason}` : '.'}`,
        });
        return;
      }

      if (decodedUid && !user.firebaseUid) {
        user.firebaseUid = decodedUid;
      }
      user.lastActiveAt = Date.now();
      await upsertUserDb(user);

      if (user.twoFactor.enabled) {
        const tempToken = await issueSessionForUser(req, res, user, 'pending_2fa');
        res.json({ requires2FA: true, tempToken });
        return;
      }

      const token = await issueSessionForUser(req, res, user, 'full');
      res.json({
        token,
        user: sanitizeUserForClient(user),
        transactions: await getUserTransactionsForClient(user.id),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      res.status(500).json({ error: msg });
    }
  });

  // ---- Forgot password (email link) ----
  const resetAttempts = new Map<string, number[]>();
  const allowResetAttempt = (key: string, max: number): boolean => {
    const now = Date.now();
    const recent = (resetAttempts.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
    if (recent.length >= max) {
      resetAttempts.set(key, recent);
      return false;
    }
    recent.push(now);
    resetAttempts.set(key, recent);
    if (resetAttempts.size > 5000) resetAttempts.clear();
    return true;
  };

  router.post('/auth/password/forgot', async (req: Request, res: Response) => {
    // Always the same answer, so nobody can use this form to find out which emails have accounts.
    const generic = { ok: true, message: 'If an account matches, we sent an email with the next steps. Check your spam folder too.' };
    try {
      const cleanId = String((req.body as { identifier?: string })?.identifier || '').trim().toLowerCase().slice(0, 200);
      if (!cleanId) {
        res.status(400).json({ error: 'Enter your email or username.' });
        return;
      }
      if (!allowResetAttempt(`ip:${req.ip}`, 8)) {
        res.status(429).json({ error: 'Too many requests. Please try again in an hour.' });
        return;
      }
      const userId = store.emailIndex[cleanId] || store.usernameIndex[cleanId];
      const user = userId ? store.users[userId] : undefined;
      if (!user || user.email.toLowerCase() === ADMIN_EMAIL || user.suspended || !allowResetAttempt(`user:${user.id}`, 3)) {
        res.json(generic);
        return;
      }
      if (user.authMethod !== 'local') {
        void sendPasswordResetEmail(user, null).catch(() => {});
        res.json(generic);
        return;
      }
      const appUrl = getPasswordResetAppUrl();
      if (!appUrl) {
        console.error('[AUTH] Password reset requested but APP_URL is not set; no email sent.');
        res.json(generic);
        return;
      }
      const token = signPasswordResetToken(user.id, user.passwordHash);
      void sendPasswordResetEmail(user, `${appUrl}/?reset=${encodeURIComponent(token)}`).catch(() => {});
      res.json(generic);
    } catch {
      res.json(generic);
    }
  });

  router.post('/auth/password/reset', async (req: Request, res: Response) => {
    try {
      const { token, newPassword } = req.body as { token?: string; newPassword?: string };
      const claim = verifyPasswordResetToken(String(token || ''));
      if (!claim) {
        res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });
        return;
      }
      if (!allowResetAttempt(`reset-ip:${req.ip}`, 20)) {
        res.status(429).json({ error: 'Too many attempts. Please try again later.' });
        return;
      }
      if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }
      const user = store.users[claim.userId];
      if (!user || user.authMethod !== 'local' || user.suspended || !passwordResetTokenMatches(claim.fingerprint, user.passwordHash)) {
        res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });
        return;
      }
      // Firebase keeps a second copy of the password. Update it when the server has admin credentials; if it
      // cannot (no service account configured, or the Firebase user is gone) the reset must still succeed, so we
      // save the new password here and unlink Firebase. Login then relies on the server hash, and the old
      // Firebase password can no longer be used to sign back in (see the Firebase fallback in /auth/login).
      if (user.firebaseUid) {
        let synced = false;
        if (adminAuth) {
          try {
            await adminAuth.updateUser(user.firebaseUid, { password: newPassword });
            synced = true;
          } catch (err) {
            console.error('[AUTH] Firebase password reset sync failed, unlinking Firebase:', err);
          }
        }
        if (!synced) user.firebaseUid = undefined;
      }
      user.passwordHash = hashPassword(newPassword);
      saveNow();
      await upsertUserDb(user);
      res.json({ ok: true });
    } catch (err) {
      console.error('[AUTH] Password reset failed:', err);
      res.status(500).json({ error: 'Password could not be saved. Please try again.' });
    }
  });

  // Google sign-ups can add a password so they can also log in with email + password.
  router.post('/auth/password/set', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      if (user.authMethod !== 'google' || user.email.toLowerCase() === ADMIN_EMAIL) {
        res.status(400).json({ error: 'This account already uses a password. Use Change Password instead.' });
        return;
      }
      if (user.passwordHash) {
        res.status(400).json({ error: 'A password is already set. Use Change Password instead.' });
        return;
      }
      const { newPassword } = req.body as { newPassword?: string };
      if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }
      user.passwordHash = hashPassword(newPassword);
      saveNow();
      await upsertUserDb(user);
      res.json({ ok: true });
    } catch (err) {
      console.error('[AUTH] Set password failed:', err);
      res.status(500).json({ error: 'Password could not be saved. Please try again.' });
    }
  });

  router.post('/auth/password/change', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (!canUsePassword(user)) {
      res.status(400).json({ error: 'Passwords for this account are managed by Google.' });
      return;
    }

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current and new passwords are required.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    if (!user.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'Choose a new password different from your current one.' });
      return;
    }

    if (user.firebaseUid && user.authMethod === 'local') {
      let synced = false;
      if (adminAuth) {
        try {
          await adminAuth.updateUser(user.firebaseUid, { password: newPassword });
          synced = true;
        } catch (err) {
          console.error('[AUTH] Firebase password update failed, unlinking Firebase:', err);
        }
      }
      if (!synced) user.firebaseUid = undefined;
    }

    const oldPasswordHash = user.passwordHash;
    user.passwordHash = hashPassword(newPassword);
    try {
      saveNow();
      await upsertUserDb(user);
      res.json({ ok: true });
    } catch (err) {
      user.passwordHash = oldPasswordHash;
      saveNow();
      if (user.firebaseUid && adminAuth) {
        try {
          await adminAuth.updateUser(user.firebaseUid, { password: currentPassword });
        } catch (rollbackErr) {
          console.error('[AUTH] Firebase password rollback failed:', rollbackErr);
        }
      }
      console.error('[AUTH] Password persistence failed:', err);
      res.status(500).json({ error: 'Password could not be saved. Please try again.' });
    }
  });

  router.post('/auth/google', async (req: Request, res: Response) => {
    try {
      const { idToken, referralCode } = req.body as { idToken?: string; referralCode?: string };
      if (!idToken) {
        res.status(400).json({ error: 'Missing Firebase ID token.' });
        return;
      }
      const decoded = await verifyFirebaseGoogleToken(idToken);
      const email = (decoded.email || '').trim().toLowerCase();
      if (!email || !decoded.email_verified) {
        res.status(403).json({ error: 'A verified Google email address is required.' });
        return;
      }

      const isAdmin = email === ADMIN_EMAIL;
      const user = await findOrRestoreFirebaseUser({
        uid: decoded.uid,
        email,
        authMethod: 'google',
        displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
        isAdmin,
        referralCode,
      });

      if (user.suspended && !isAdmin) {
        res.status(403).json({
          error: `Account suspended${user.suspensionReason ? `: ${user.suspensionReason}` : '.'}`,
        });
        return;
      }

      if (user.twoFactor.enabled) {
        const tempToken = await issueSessionForUser(req, res, user, 'pending_2fa');
        res.json({ requires2FA: true, tempToken });
        return;
      }

      const token = await issueSessionForUser(req, res, user, 'full');
      res.json({
        token,
        user: sanitizeUserForClient(user),
        transactions: await getUserTransactionsForClient(user.id),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google token verification failed.';
      res.status(401).json({ error: message });
    }
  });

  router.post('/auth/firebase-resume', async (req: Request, res: Response) => {
    try {
      const { idToken } = req.body as { idToken?: string };
      if (!idToken) {
        res.status(400).json({ error: 'Missing Firebase ID token.' });
        return;
      }
      const decoded = await verifyFirebaseGoogleToken(idToken);
      const email = (decoded.email || '').trim().toLowerCase();
      if (!email) {
        res.status(401).json({ error: 'Firebase token has no email claim.' });
        return;
      }

      const signInProvider = (decoded.firebase as { sign_in_provider?: string } | undefined)
        ?.sign_in_provider;
      const authMethod: 'google' | 'local' =
        signInProvider === 'google.com' ? 'google' : 'local';
      const isAdmin =
        email === ADMIN_EMAIL && Boolean(decoded.email_verified) && authMethod === 'google';

      if (email === ADMIN_EMAIL && !isAdmin) {
        res.status(403).json({ error: 'Admin account requires verified Google Sign-In.' });
        return;
      }

      const user = await findOrRestoreFirebaseUser({
        uid: decoded.uid,
        email,
        authMethod,
        displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
        isAdmin,
      });

      if (user.suspended && !isAdmin) {
        res.status(403).json({
          error: `Account suspended${user.suspensionReason ? `: ${user.suspensionReason}` : '.'}`,
        });
        return;
      }

      const token = await issueSessionForUser(req, res, user, 'full');
      res.json({
        token,
        user: sanitizeUserForClient(user),
        transactions: await getUserTransactionsForClient(user.id),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Firebase session resume failed.';
      res.status(401).json({ error: message });
    }
  });

  // ---- Native player app: pairing code + game handoff ---------------------------------------------
  // A signed-in player presses "Pair Android app" on the website and types the code into the app (works for
  // Google accounts too). The app also asks for a 60-second handoff code to open the web games already signed in.
  const appCodes = new Map<string, { userId: string; expiresAt: number }>();
  const appCodeAttempts = new Map<string, { n: number; resetAt: number }>();
  const makeAppCode = (userId: string, ttlMs: number): { code: string; expiresAt: number } => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (const [c, v] of appCodes) {
      if (v.expiresAt < Date.now() || v.userId === userId) appCodes.delete(c);
    }
    let code = '';
    for (let i = 0; i < 8; i++) code += alphabet[crypto.randomInt(0, alphabet.length)];
    const expiresAt = Date.now() + ttlMs;
    appCodes.set(code, { userId, expiresAt });
    return { code, expiresAt };
  };

  router.post('/auth/app-pairing', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.isAdmin) {
      res.status(403).json({ error: 'Admin accounts use the HourDrop Admin app.' });
      return;
    }
    res.json(makeAppCode(user.id, 5 * 60_000));
  });

  router.post('/auth/app-handoff', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.isAdmin) {
      res.status(403).json({ error: 'Admin accounts use the HourDrop Admin app.' });
      return;
    }
    res.json(makeAppCode(user.id, 60_000));
  });

  router.post('/auth/app-pair', async (req: Request, res: Response) => {
    const now = Date.now();
    const key = `app:${req.ip}`;
    const att = appCodeAttempts.get(key);
    if (!att || att.resetAt < now) appCodeAttempts.set(key, { n: 1, resetAt: now + 15 * 60_000 });
    else if (++att.n > 15) {
      res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
      return;
    }
    const code = String((req.body as { code?: unknown })?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const entry = appCodes.get(code);
    appCodes.delete(code); // single use
    if (!entry || entry.expiresAt < now) {
      res.status(401).json({ error: 'That code is wrong or has expired. Generate a new one.' });
      return;
    }
    const user = store.users[entry.userId];
    if (!user || user.suspended || user.isAdmin) {
      res.status(403).json({ error: 'This account cannot be paired.' });
      return;
    }
    const token = await issueSessionForUser(req, res, user, 'full');
    let appBonus: Awaited<ReturnType<typeof grantAppBonusIfEligible>> = null;
    try {
      appBonus = await grantAppBonusIfEligible(user);
      if (appBonus) await upsertUserDb(user);
    } catch (e) {
      console.error('[APP BONUS] grant failed', e);
    }
    res.json({ token, appBonus, user: sanitizeUserForClient(user), transactions: await getUserTransactionsForClient(user.id) });
  });

  // ---- Admin app phone notifications (choose which alerts you want) ----------------------------------
  router.get('/admin/push/status', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const token = String(req.query.token || '');
    res.json({ configured: isPushConfigured(), prefs: token ? await getAdminDevicePrefs(token) : null });
  });
  router.post('/admin/push/register', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const { token, prefs } = req.body as { token?: unknown; prefs?: unknown };
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
      res.status(400).json({ error: 'Invalid device token.' });
      return;
    }
    const clean = sanitizePrefs(prefs);
    await registerAdminDevice(token, clean);
    res.json({ ok: true, configured: isPushConfigured(), prefs: clean });
  });
  router.post('/admin/push/unregister', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const token = (req.body as { token?: unknown })?.token;
    if (typeof token === 'string') await unregisterAdminDevice(token);
    res.json({ ok: true });
  });

  // ---- Native admin app pairing ------------------------------------------------------------------
  // The admin account signs in with Google only, which cannot run inside an app. The admin presses "Pair app"
  // in the website console (already Google-verified), gets a one-time code valid for 5 minutes, and types it
  // into the HourDrop Admin app. The code is single-use and never stored on disk.
  const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const PAIR_TTL_MS = 5 * 60_000;
  const adminPairCodes = new Map<string, { userId: string; expiresAt: number }>();
  const pairAttempts = new Map<string, { n: number; resetAt: number }>();
  const allowPairAttempt = (key: string): boolean => {
    const now = Date.now();
    const cur = pairAttempts.get(key);
    if (!cur || cur.resetAt < now) {
      pairAttempts.set(key, { n: 1, resetAt: now + 15 * 60_000 });
      return true;
    }
    cur.n += 1;
    return cur.n <= 10;
  };

  router.post('/admin/app-pairing', requireAdmin, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.email.toLowerCase() !== ADMIN_EMAIL || user.authMethod !== 'google') {
      res.status(403).json({ error: 'Only the verified admin account can pair the admin app.' });
      return;
    }
    for (const [code, v] of adminPairCodes) {
      if (v.userId === user.id || v.expiresAt < Date.now()) adminPairCodes.delete(code);
    }
    let code = '';
    for (let i = 0; i < 8; i++) code += PAIR_ALPHABET[crypto.randomInt(0, PAIR_ALPHABET.length)];
    const expiresAt = Date.now() + PAIR_TTL_MS;
    adminPairCodes.set(code, { userId: user.id, expiresAt });
    res.json({ code, expiresAt });
  });

  router.post('/auth/admin-app-pair', async (req: Request, res: Response) => {
    if (!allowPairAttempt(`pair:${req.ip}`)) {
      res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
      return;
    }
    const code = String((req.body as { code?: unknown })?.code ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const entry = adminPairCodes.get(code);
    adminPairCodes.delete(code); // single use, even when expired
    if (!entry || entry.expiresAt < Date.now()) {
      res.status(401).json({ error: 'That code is wrong or has expired. Generate a new one in the website admin console.' });
      return;
    }
    const user = store.users[entry.userId];
    if (!user || user.suspended || user.email.toLowerCase() !== ADMIN_EMAIL || user.authMethod !== 'google') {
      res.status(403).json({ error: 'Admin account unavailable.' });
      return;
    }
    const token = await issueSessionForUser(req, res, user, 'full');
    res.json({ token, user: sanitizeUserForClient(user) });
  });

  router.post('/auth/verify-2fa', async (req: Request, res: Response) => {
    try {
      const { tempToken, code } = req.body as { tempToken?: string; code?: string };
      const cleanTemp = tempToken || '';
      const payload = verifySessionToken(cleanTemp);
      if (!payload || payload.stage !== 'pending_2fa') {
        res.status(401).json({ error: '2FA challenge expired. Please sign in again.' });
        return;
      }
      const dbSession = await getSessionByTokenDb(cleanTemp);
      if (!dbSession || dbSession.stage !== 'pending_2fa') {
        res.status(401).json({ error: '2FA challenge expired. Please sign in again.' });
        return;
      }
      const user = store.users[payload.userId] || (await getUserByIdDb(payload.userId)) || undefined;
      if (!user || !user.twoFactor.enabled) {
        res.status(400).json({ error: '2FA is not active on this account.' });
        return;
      }
      if (!consumeTotpOrRecovery(user, code || '')) {
        res.status(401).json({ error: 'Invalid 2FA or recovery code.' });
        return;
      }

      await deleteSessionByTokenDb(cleanTemp);
      await upsertUserDb(user);
      const token = await issueSessionForUser(req, res, user, 'full');

      res.json({
        token,
        user: sanitizeUserForClient(user),
        transactions: await getUserTransactionsForClient(user.id),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : '2FA verification failed.' });
    }
  });

  router.post('/auth/logout', async (req: Request, res: Response) => {
    const token = extractSessionToken(req);
    if (token) {
      try {
        await deleteSessionByTokenDb(token);
      } catch {
        // Ignore missing session deletion errors
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // =======================
  // WALLET & TRANSACTIONS
  // =======================
  router.get('/wallet', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const transactions = await getUserTransactionsForClient(user.id);
    res.json({
      user: sanitizeUserForClient(user),
      rates: store.rainConfig.rates,
      depositCurrencies: store.depositCurrencies,
      transactions,
    });
  });

  // Market prices for the native coins the cashier converts (SOL, TRX). USDT is always $1.
  router.get('/wallet/coin-prices', async (_req: AuthedRequest, res: Response) => {
    const prices = await getCoinPrices().catch(() => ({}));
    res.json({ prices: { USDT: 1, ...prices }, at: Date.now() });
  });

  router.post('/wallet/deposit', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }
    const settings = getSiteSettings();
    if (settings.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
      res.status(503).json({ error: settings.maintenanceMessage || 'Platform maintenance in progress.' });
      return;
    }
    if (!settings.depositsEnabled && !user.isAdmin) {
      res.status(403).json({ error: 'Deposits are temporarily paused by Admin.' });
      return;
    }
    const { depositCurrencyId, network, tokenAmount, usdAmount, amount, txHash } = req.body as {
      depositCurrencyId?: string;
      network?: string;
      tokenAmount?: number;
      usdAmount?: number;
      amount?: number;
      txHash?: string;
    };

    const availableCurrencies = ensureDefaultDepositCurrencies(store.depositCurrencies);
    let selectedCfg = depositCurrencyId
      ? availableCurrencies.find((c) => c.id === depositCurrencyId)
      : undefined;

    if (!selectedCfg && network) {
      const cleanNet = String(network).trim().toUpperCase();
      selectedCfg =
        availableCurrencies.find(
          (c) => c.symbol.toUpperCase() === 'USDT' && c.network.toUpperCase() === cleanNet
        ) ||
        availableCurrencies.find((c) => c.network.toUpperCase() === cleanNet);
    }

    if (!selectedCfg) {
      selectedCfg =
        availableCurrencies.find((c) => c.id === DEFAULT_USDT_ERC20_ID && c.enabled) ||
        availableCurrencies.find((c) => c.enabled) ||
        availableCurrencies[0];
    }

    if (!selectedCfg || !selectedCfg.enabled) {
      res.status(400).json({ error: 'This deposit currency/network is currently disabled by Admin.' });
      return;
    }

    const currency: Currency = 'USDT';
    // BNB, SOL and TRX are converted at the market rate; the admin's fixed rate is only a fallback.
    const livePrice = ['BNB', 'SOL', 'TRX'].includes(selectedCfg.symbol.toUpperCase())
      ? await getCoinUsdPrice(selectedCfg.symbol)
      : null;
    const usdRate = livePrice ?? (selectedCfg.usdRate > 0 ? selectedCfg.usdRate : 1);
    let nativeAmt = 0;
    let creditUsdt = 0;

    if (typeof tokenAmount === 'number' && Number.isFinite(tokenAmount) && tokenAmount > 0) {
      nativeAmt = tokenAmount;
      creditUsdt = roundCrypto(currency, tokenAmount * usdRate);
    } else if (typeof usdAmount === 'number' && Number.isFinite(usdAmount) && usdAmount > 0) {
      creditUsdt = roundCrypto(currency, usdAmount);
      nativeAmt = usdAmount / usdRate;
    } else if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
      nativeAmt = amount;
      creditUsdt = roundCrypto(currency, amount * usdRate);
    } else {
      res.status(400).json({ error: `Enter a valid ${selectedCfg.symbol} deposit amount.` });
      return;
    }

    const minUsd = Math.max(0.1, Number(selectedCfg.minDepositUsd) || 1);
    if (creditUsdt + 1e-9 < minUsd) {
      res.status(400).json({
        error: `Minimum deposit for ${selectedCfg.symbol} (${selectedCfg.network}) is $${minUsd.toFixed(2)} USD.`,
      });
      return;
    }
    if (creditUsdt > 1_000_000) {
      res.status(400).json({ error: 'Single deposit limit is $1,000,000 USDT.' });
      return;
    }
    if (creditUsdt <= 0) {
      res.status(400).json({ error: 'Deposit amount is too small.' });
      return;
    }
    const limitBlock = depositLimitBlock(user, creditUsdt);
    if (limitBlock) {
      res.status(403).json({ error: limitBlock });
      return;
    }

    const cleanTxHash = (txHash || '').trim().slice(0, 120);
    let assignedAddress = selectedCfg.address;
    if (
      selectedCfg.symbol.toUpperCase() === 'USDT' &&
      (selectedCfg.network === 'ERC20' || selectedCfg.network === 'BEP20')
    ) {
      const userOverride = user.depositAddresses[selectedCfg.network];
      if (
        userOverride &&
        userOverride.length >= 10 &&
        userOverride.toLowerCase() !== DEFAULT_USDT_DEPOSIT_ADDRESS.toLowerCase() &&
        userOverride.toLowerCase() !== '0xb4699ce31109b39dc5c90c1e14d85dbaaeeefe87'
      ) {
        assignedAddress = userOverride;
      }
    }

    const isDefaultUsdt =
      selectedCfg.symbol.toUpperCase() === 'USDT' &&
      (selectedCfg.network === 'ERC20' || selectedCfg.network === 'BEP20');
    const txNetworkTag = isDefaultUsdt
      ? selectedCfg.network
      : (
          selectedCfg.symbol.toUpperCase() === selectedCfg.network.toUpperCase()
            ? selectedCfg.symbol.toUpperCase()
            : `${selectedCfg.symbol.toUpperCase()}·${selectedCfg.network}`
        ).slice(0, 16);

    const nativePretty =
      selectedCfg.symbol.toUpperCase() === 'USDT'
        ? `${creditUsdt.toFixed(2)} USDT`
        : `${Number(nativeAmt.toFixed(6))} ${selectedCfg.symbol} (≈ ${creditUsdt.toFixed(2)} USDT)`;

    const tx = recordTransaction(
      user.id,
      'deposit',
      currency,
      creditUsdt,
      `${selectedCfg.symbol} (${selectedCfg.network}) deposit awaiting on-chain confirmation: ${nativePretty} -> ${assignedAddress.slice(0, 10)}...${assignedAddress.slice(-6)}`,
      {
        status: 'pending',
        network: txNetworkTag,
        walletType: 'main',
        address: assignedAddress,
        txHash: cleanTxHash || undefined,
      }
    );
    registerDepositExpectation(tx.id, {
      symbol: selectedCfg.symbol,
      network: selectedCfg.network,
      nativeAmount: nativeAmt,
      recipientAddress: assignedAddress,
    });
    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);

    // Attempt immediate on-chain verification (bounded to 4s so the submit response stays snappy)
    let autoApproved = false;
    try {
      const checkRes = await Promise.race([
        verifySinglePendingDepositOnchain(tx),
        new Promise<{ approved: boolean }>((resolve) =>
          setTimeout(() => resolve({ approved: false }), 4000)
        ),
      ]);
      autoApproved = checkRes.approved;
    } catch {
      autoApproved = false;
    }

    if (!autoApproved) {
      notifyAdminWalletQueueChanged();
      notifyUserTransactionEvent(user.id, {
        id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
        txId: tx.id,
        type: 'deposit',
        status: 'pending',
        amount: creditUsdt,
        network: txNetworkTag,
        address: assignedAddress,
        txHash: cleanTxHash || undefined,
        message: `Deposit request submitted: ${nativePretty} via ${selectedCfg.network}. Scanning on-chain every 20s for automatic approval.`,
        createdAt: tx.createdAt,
      });
      notifyAdminTransactionRequest({
        id: `antf_${crypto.randomUUID().slice(0, 10)}`,
        txId: tx.id,
        userId: user.id,
        username: user.username,
        email: user.email,
        type: 'deposit',
        amount: creditUsdt,
        network: txNetworkTag,
        address: assignedAddress,
        txHash: cleanTxHash || undefined,
        createdAt: tx.createdAt,
      });
      void sendDepositRequestedEmail(user, tx);
      pushToAdmin('approvals', 'Deposit request', `${user.username}: ${creditUsdt.toFixed(2)} USDT`, { screen: 'requests' });
    }

    res.json({
      pending: !autoApproved,
      autoApproved,
      user: sanitizeUserForClient(user),
      transaction: tx,
      transactions: await getUserTransactionsForClient(user.id),
    });
  });

  router.post(
    '/wallet/deposits/:txId/check-onchain',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const { txId } = req.params;
      const tx = store.transactions.find(
        (t) => t.id === txId && t.userId === user.id && t.type === 'deposit'
      );
      if (!tx) {
        res.status(404).json({ error: 'Deposit transaction not found.' });
        return;
      }
      if (tx.status === 'approved') {
        res.json({
          approved: true,
          alreadyApproved: true,
          user: sanitizeUserForClient(user),
          transaction: tx,
          transactions: await getUserTransactionsForClient(user.id),
        });
        return;
      }
      if (tx.status !== 'pending') {
        res.status(400).json({ error: `Deposit has already been ${tx.status}.` });
        return;
      }

      const result = await verifySinglePendingDepositOnchain(tx);
      res.json({
        approved: result.approved,
        matchedTxHash: result.matchedTxHash,
        reason: result.reason,
        user: sanitizeUserForClient(user),
        transaction: tx,
        transactions: await getUserTransactionsForClient(user.id),
      });
    }
  );

  router.post('/wallet/swap', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.status(400).json({
      error: 'Asset swap removed. HourDrop operates exclusively on USDT (ERC20 / BEP20).',
    });
  });

  router.post('/wallet/transfer-rain', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }
    if (
      user.activeOriginals?.walletType === 'rain' ||
      getActiveLudoMatchForUser(user.id)?.walletType === 'rain'
    ) {
      res.status(400).json({ error: 'Finish your active Rain Wallet game round first.' });
      return;
    }
    const rainBal = roundCrypto('USDT', user.rainBalanceUsdt || 0);
    if (rainBal <= 0) {
      res.status(400).json({ error: 'No Rain Wallet balance available to transfer.' });
      return;
    }
    const rainWager = Math.max(0, user.rainWagerRemainingUsd || 0);
    if (rainWager > 0.005) {
      res.status(400).json({
        error: `Complete $${rainWager.toFixed(2)} more Rain Wallet wager (>= 1.20x multiplier) before moving to Main Wallet.`,
      });
      return;
    }

    const rawAmt = (req.body as { amount?: number } | undefined)?.amount;
    let transferAmt = rainBal;
    if (rawAmt !== undefined) {
      if (typeof rawAmt !== 'number' || !Number.isFinite(rawAmt) || rawAmt <= 0) {
        res.status(400).json({ error: 'Enter a valid transfer amount.' });
        return;
      }
      transferAmt = roundCrypto('USDT', rawAmt);
      if (transferAmt <= 0) {
        res.status(400).json({ error: 'Enter a valid transfer amount.' });
        return;
      }
      if (transferAmt > rainBal + 1e-8) {
        res.status(400).json({ error: 'Amount exceeds your Rain Wallet balance.' });
        return;
      }
      if (transferAmt > rainBal) transferAmt = rainBal;
    }

    const remainingRain = roundCrypto('USDT', Math.max(0, rainBal - transferAmt));
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + transferAmt);
    user.rainBalanceUsdt = remainingRain < 0.005 ? 0 : remainingRain;
    user.rainWagerRemainingUsd = 0;
    if (user.rainBalanceUsdt === 0) {
      user.rainWagerTargetUsd = 0;
    }
    const tx = recordTransaction(
      user.id,
      'rain_unlock',
      'USDT',
      transferAmt,
      `Transferred ${transferAmt.toFixed(4)} USDT from Rain Wallet to Main Wallet`,
      { walletType: 'main' }
    );
    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);
    notifyUserWalletUpdated(user.id);

    res.json({
      user: sanitizeUserForClient(user),
      transactions: await getUserTransactionsForClient(user.id),
    });
  });

  router.post('/wallet/transfer-bonus', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }
    if (
      user.activeOriginals?.walletType === 'bonus' ||
      getActiveLudoMatchForUser(user.id)?.walletType === 'bonus'
    ) {
      res.status(400).json({ error: 'Finish your active Bonus Wallet game round first.' });
      return;
    }
    const bonusBal = roundCrypto('USDT', user.bonusBalanceUsdt || 0);
    if (bonusBal <= 0) {
      res.status(400).json({ error: 'No Bonus Wallet balance available to transfer.' });
      return;
    }
    const bonusWager = Math.max(0, user.bonusWagerRemainingUsd || 0);
    if (bonusWager > 0.005) {
      res.status(400).json({
        error: `Complete $${bonusWager.toFixed(2)} more Bonus Wallet wager (>= 1.20x multiplier) before moving to Main Wallet.`,
      });
      return;
    }

    // Max-transfer cap: only up to the cap can move; whatever is above it is removed after the transfer.
    const capUsd = getBonusTransferCapUsd(user);
    const transferable = capUsd > 0 ? roundCrypto('USDT', Math.min(bonusBal, capUsd)) : bonusBal;
    const overCapUsd = roundCrypto('USDT', Math.max(0, bonusBal - transferable));

    const rawAmt = (req.body as { amount?: number } | undefined)?.amount;
    let transferAmt = transferable;
    if (rawAmt !== undefined) {
      if (typeof rawAmt !== 'number' || !Number.isFinite(rawAmt) || rawAmt <= 0) {
        res.status(400).json({ error: 'Enter a valid transfer amount.' });
        return;
      }
      transferAmt = roundCrypto('USDT', rawAmt);
      if (transferAmt <= 0) {
        res.status(400).json({ error: 'Enter a valid transfer amount.' });
        return;
      }
      if (transferAmt > transferable + 1e-8) {
        res.status(400).json({
          error:
            capUsd > 0 && transferable < bonusBal
              ? `Max transfer is $${transferable.toFixed(2)} USDT. Anything above the max is removed after you transfer.`
              : 'Amount exceeds your Bonus Wallet balance.',
        });
        return;
      }
      if (transferAmt > transferable) transferAmt = transferable;
    }

    const remainingBonus = roundCrypto('USDT', Math.max(0, transferable - transferAmt));
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + transferAmt);
    user.bonusBalanceUsdt = remainingBonus < 0.005 ? 0 : remainingBonus;
    user.bonusWagerRemainingUsd = 0;
    user.codeTransferCapUsd = 0;
    if (user.bonusBalanceUsdt === 0) {
      user.bonusWagerTargetUsd = 0;
    }
    const tx = recordTransaction(
      user.id,
      'bonus_unlock',
      'USDT',
      transferAmt,
      `Transferred ${transferAmt.toFixed(4)} USDT from Bonus Wallet to Main Wallet${overCapUsd > 0.005 ? ` (max transfer $${capUsd.toFixed(2)}; ${overCapUsd.toFixed(4)} USDT above the max was removed)` : ''}`,
      { walletType: 'main' }
    );
    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);
    notifyUserWalletUpdated(user.id);

    res.json({
      user: sanitizeUserForClient(user),
      transactions: await getUserTransactionsForClient(user.id),
    });
  });

  router.post('/wallet/withdraw', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }
    const settings = getSiteSettings();
    if (settings.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
      res.status(503).json({ error: settings.maintenanceMessage || 'Platform maintenance in progress.' });
      return;
    }
    if (!settings.withdrawalsEnabled && !user.isAdmin) {
      res.status(403).json({ error: settings.withdrawalsPausedMessage });
      return;
    }
    if (settings.requireKycForWithdrawal && user.kyc.status !== 'verified' && !user.isAdmin) {
      res.status(403).json({ error: 'KYC identity verification is required before withdrawing funds.' });
      return;
    }

    // Main Wallet has 0x wagering on deposited funds; Rain & Bonus live in separate wallets.

    const { network, amount, address, coin } = req.body as {
      network?: string;
      amount?: number;
      address?: string;
      coin?: string;
    };
    const cleanCoin = String(coin || 'USDT').trim().toUpperCase();
    const chain: ChainCode = normalizeChain(network) ?? 'ERC20';
    const allowed = withdrawOptionsFrom([
      ...ensureDefaultDepositCurrencies(store.depositCurrencies),
      ...activeAutoCoins().map((a) => ({ symbol: a.coin, network: a.chain, enabled: true })),
      // BNB and USDC on BNB Smart Chain can be withdrawn whenever players can deposit them to their own address.
      ...bep20AutoCoins().map((a) => ({ symbol: a.coin, network: a.chain, enabled: true })),
    ]);
    if (!coinAllowedOnChain(cleanCoin, chain) || !allowed.some((o) => o.coin === cleanCoin && o.chain === chain)) {
      res.status(400).json({ error: `${cleanCoin} withdrawals on ${CHAIN_LABELS[chain]} are not available.` });
      return;
    }
    const cleanNetwork = txNetworkTagFor(cleanCoin, chain);
    const currency: Currency = 'USDT';

    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Enter a valid USDT withdrawal amount.' });
      return;
    }
    if (amount + 1e-9 < settings.minWithdrawalUsd) {
      res.status(400).json({ error: `Minimum withdrawal is $${settings.minWithdrawalUsd.toFixed(2)} USDT.` });
      return;
    }
    if (amount > settings.maxWithdrawalUsd) {
      res.status(400).json({ error: `Maximum single withdrawal is $${settings.maxWithdrawalUsd.toLocaleString()} USDT.` });
      return;
    }
    const cleanAddr = (address || '').trim();
    if (!isAddressForChain(chain, cleanAddr)) {
      res.status(400).json({ error: `Enter a valid ${CHAIN_LABELS[chain]} address for ${cleanCoin}.` });
      return;
    }
    // Stablecoins pay 1:1; BNB, SOL and TRX are paid at the market rate when the request is made.
    let payoutNote = `${roundCrypto(currency, amount)} ${cleanCoin}`;
    if (!isStablecoin(cleanCoin)) {
      const price = await getCoinUsdPrice(cleanCoin);
      if (!price) {
        res.status(503).json({ error: `The ${cleanCoin} price is not available right now. Please try again in a minute.` });
        return;
      }
      payoutNote = `${Number((amount / price).toFixed(6))} ${cleanCoin} (≈ ${roundCrypto(currency, amount)} USDT @ $${price.toFixed(4)})`;
    }
    if ((user.balances.USDT || 0) + 1e-12 < amount) {
      res.status(400).json({ error: 'Insufficient Main USDT balance.' });
      return;
    }
    const loanBlock = loanBlockReason(user, amount);
    if (loanBlock) {
      res.status(403).json({ error: loanBlock });
      return;
    }

    const cleanAmount = roundCrypto(currency, amount);
    user.balances.USDT = roundCrypto(currency, user.balances.USDT - cleanAmount);
    const tx = recordTransaction(
      user.id,
      'withdrawal',
      currency,
      -cleanAmount,
      `${cleanCoin} (${cleanNetwork}) withdrawal pending admin approval (5–20 mins${settings.requireKycForWithdrawal ? ' · KYC Verified' : ' · No KYC'}): ${payoutNote} to ${cleanAddr.slice(0, 10)}...${cleanAddr.slice(-6)}`,
      {
        status: 'pending',
        network: cleanNetwork,
        walletType: 'main',
        address: cleanAddr,
      }
    );
    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);
    pushToAdmin('approvals', 'Withdrawal request', `${user.username}: ${cleanAmount.toFixed(2)} USD as ${cleanCoin} (${cleanNetwork})`, { screen: 'requests' });
    notifyAdminWalletQueueChanged();
    notifyUserTransactionEvent(user.id, {
      id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
      txId: tx.id,
      type: 'withdrawal',
      status: 'pending',
      amount: cleanAmount,
      network: cleanNetwork,
      address: cleanAddr,
      message: `Withdrawal request submitted: ${payoutNote} (${cleanNetwork}) awaiting admin approval.`,
      createdAt: tx.createdAt,
    });
    notifyAdminTransactionRequest({
      id: `antf_${crypto.randomUUID().slice(0, 10)}`,
      txId: tx.id,
      userId: user.id,
      username: user.username,
      email: user.email,
      type: 'withdrawal',
      amount: cleanAmount,
      network: cleanNetwork,
      address: cleanAddr,
      createdAt: tx.createdAt,
    });
    void sendWithdrawRequestedEmail(user, tx);

    res.json({
      pending: true,
      user: sanitizeUserForClient(user),
      transaction: tx,
      estimatedTime: '5–20 mins',
      transactions: await getUserTransactionsForClient(user.id),
    });
  });

  // =======================
  // AUTOMATIC KYC PIPELINE
  // =======================
  // Players upload to AEGT, not to us. A link lasts 30 minutes.
  const aegtStarts = new Map<string, number[]>();
  router.post('/kyc/aegt-start', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (!aegtEnabled()) {
      res.status(503).json({ error: 'Verification is not available right now. Please try again later.' });
      return;
    }
    const level2 = req.body?.level === 2;
    try {
      if (level2) {
        const address = await addressStatus(user.id);
        if (user.kyc.status !== 'verified' || address === 'pending' || address === 'verified') {
          res.status(409).json({ error: user.kyc.status !== 'verified' ? 'Finish Level 1 (identity) first.' : 'Your address is already sent.' });
          return;
        }
      } else if (user.kyc.status === 'verified' || user.kyc.status === 'pending') {
        res.status(409).json({ error: user.kyc.status === 'verified' ? 'KYC is already verified on this account.' : 'Your documents are already awaiting review.' });
        return;
      }
      const recent = (aegtStarts.get(user.id) ?? []).filter((t) => t > Date.now() - 3_600_000);
      if (recent.length >= 6) {
        res.status(429).json({ error: 'Too many tries. Please wait an hour.' });
        return;
      }
      aegtStarts.set(user.id, [...recent, Date.now()]);
      const url = await createAegtSession({
        level: level2 ? 'level_3' : 'level_1',
        client_reference: user.id,
        callback_url: `${(process.env.APP_URL || 'https://hourdrop.online').replace(/\/+$/, '')}/api/kyc/aegt-callback`,
        // Level 2 must be the same person as Level 1, so those details cannot be changed.
        ...(level2 ? { prefill: { full_name: user.kyc.fullName ?? '', dob: user.kyc.dateOfBirth ?? '', nationality: user.kyc.country ?? '', document_type: user.kyc.documentType ?? '' }, lock_details: true } : {}),
      });
      res.json({ url });
    } catch (err) {
      console.warn('[aegt] could not start:', err instanceof Error ? err.message : err);
      res.status(503).json({ error: 'Verification is not available right now. Please try again later.' });
    }
  });

  // No login: AEGT calls this, and the signature proves it.
  router.post('/kyc/aegt-callback', async (req: Request, res: Response) => {
    const data = openCallback(req.body, process.env.AEGT_API_KEY ?? '');
    const result = data && parseAegt(data);
    const user = data && store.users[String(data.client_reference)];
    if (!data || !result || !result.ref) {
      res.status(401).json({ error: 'Not accepted.' });
      return;
    }
    if (!user) {
      res.json({ ok: true });
      return;
    }
    const text = (k: string, max: number) => String(data[k] ?? '').replace(/[<>]/g, '').trim().slice(0, max);
    try {
      const now = Date.now();
      if (data.level === 'level_3') {
        const address = await addressStatus(user.id);
        if (user.kyc.status === 'verified' && address !== 'pending' && address !== 'verified') {
          await saveAegtAddress(user.id, text('address', 400), result.ref, now);
          pushToAdmin('kyc', 'Proof of address', `${user.username} sent a proof of address to AEGT.`, { screen: 'users' });
          await recordAegt({ userId: user.id, level: 'level_3', docKey: String(now) }, result);
        }
      } else if (data.level === 'level_1' && user.kyc.status !== 'verified' && user.kyc.status !== 'pending') {
        const fullName = text('full_name', 100);
        const country = text('nationality', 64);
        const documentType = text('document_type', 30) as 'passport' | 'national_id' | 'drivers_license';
        const number = text('document_number', 40).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
        const age = computeAgeYears(text('dob', 10));
        const docHash = sha256Hex(`${country.toUpperCase()}:${documentType}:${number}`);
        const owner = store.kycDocumentHashes[docHash];
        const refused = age === null || age < 18 ? 'You must be 18 or older.' : number.length < 6 ? 'The document number is too short.' : owner && owner !== user.id ? 'This identity document is already linked to another account.' : '';
        user.kyc = {
          status: refused ? 'rejected' : 'pending',
          rejectionReason: refused || undefined,
          fullName,
          country,
          dateOfBirth: text('dob', 10),
          documentType,
          documentNumberMasked: `${'*'.repeat(Math.max(2, number.length - 4))}${number.slice(-4)}`,
          documentHash: docHash,
          aegtRef: result.ref,
          submittedAt: now,
        };
        if (!refused) {
          store.kycDocumentHashes[docHash] = user.id;
          await upsertKycHashDb(docHash, user.id);
        }
        saveNow();
        await upsertUserDb(user);
        pushToAdmin('kyc', 'KYC submitted', `${user.username} sent identity documents to AEGT.`, { screen: 'users' });
        if (!refused) await recordAegt({ userId: user.id, level: 'level_1', docKey: `${docHash}:${now}` }, result);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('[aegt] could not save a result:', err);
      res.status(500).json({ error: 'Please send again.' });
    }
  });

  router.get('/kyc/check-result', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { kyc, id } = req.authUser!;
    res.json({ status: kyc.status, reason: kyc.rejectionReason ?? null, checks: kyc.status === 'pending' ? await aegtReasons(id, 'level_1', `${kyc.documentHash}:${kyc.submittedAt}`) : [] });
  });

  // =======================
  // 2FA TOTP SECURITY
  // =======================
  router.post('/security/2fa/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const secret = generateBase32Secret(20);
      user.twoFactor.pendingSecret = secret;
      saveNow();
      await upsertUserDb(user);

      const otpauthUri = `otpauth://totp/HourDrop:${encodeURIComponent(user.email)}?secret=${secret}&issuer=HourDrop&algorithm=SHA1&digits=6&period=30`;
      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
        width: 200,
        margin: 1,
        color: { dark: '#0B0E14', light: '#FFFFFF' },
      });

      res.json({ secret, otpauthUri, qrCodeDataUrl });
    } catch {
      res.status(500).json({ error: 'Failed to generate 2FA QR code.' });
    }
  });

  router.post('/security/2fa/enable', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { code } = req.body as { code?: string };
    const pending = user.twoFactor.pendingSecret;
    if (!pending) {
      res.status(400).json({ error: 'Start 2FA setup first.' });
      return;
    }
    if (!verifyTotpCode(pending, code || '')) {
      res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      return;
    }

    const recoveryCodes = generateRecoveryCodes(6);
    user.twoFactor = {
      enabled: true,
      secret: pending,
      pendingSecret: undefined,
      recoveryCodeHashes: recoveryCodes.map((c) => sha256Hex(c.toUpperCase())),
      enabledAt: Date.now(),
    };
    saveNow();
    await upsertUserDb(user);

    res.json({ recoveryCodes, user: sanitizeUserForClient(user) });
  });

  router.post('/security/2fa/disable', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { code } = req.body as { code?: string };
    if (!user.twoFactor.enabled) {
      res.status(400).json({ error: '2FA is not enabled.' });
      return;
    }
    if (!consumeTotpOrRecovery(user, code || '')) {
      res.status(401).json({ error: 'Invalid 2FA or recovery code.' });
      return;
    }
    user.twoFactor = {
      enabled: false,
      recoveryCodeHashes: [],
    };
    saveNow();
    await upsertUserDb(user);
    res.json({ user: sanitizeUserForClient(user) });
  });

  // =======================
  // PLAYER PROFILE (USERNAME, AVATAR & THEME)
  // =======================
  const handleUpdateProfile = async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Suspended accounts cannot modify profile settings.' });
      return;
    }

    const { username, avatarUrl } = req.body as {
      username?: string;
      avatarUrl?: string | null;
    };

    let changed = false;

    if (typeof username === 'string') {
      const cleanUsername = username.trim();
      const usernameErr = validateUsernameChoice(cleanUsername, user.id);
      if (usernameErr) {
        res.status(usernameErr.includes('taken') ? 409 : 400).json({ error: usernameErr });
        return;
      }
      if (cleanUsername !== user.username) {
        const oldLower = user.username.toLowerCase();
        const newLower = cleanUsername.toLowerCase();
        if (store.usernameIndex[oldLower] === user.id) {
          delete store.usernameIndex[oldLower];
        }
        user.username = cleanUsername;
        store.usernameIndex[newLower] = user.id;
        changed = true;
      }
    }

    if (avatarUrl !== undefined) {
      if (avatarUrl === null || avatarUrl === '') {
        if (user.avatarUrl !== undefined) {
          user.avatarUrl = undefined;
          changed = true;
        }
      } else if (typeof avatarUrl === 'string') {
        let trimmed = avatarUrl.trim();
        // The app may send back the short link it was given for the current picture.
        if (user.avatarUrl && trimmed === avatarLink(user.avatarUrl)) trimmed = user.avatarUrl;
        if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
          res.status(400).json({
            error: 'Avatar image is too large after compression. Please choose a smaller image.',
          });
          return;
        }
        if (!SAFE_AVATAR_DATA_URL_RE.test(trimmed)) {
          res.status(400).json({
            error: 'Avatar must be a valid PNG, JPEG, or WebP image.',
          });
          return;
        }
        if (trimmed !== user.avatarUrl) {
          user.avatarUrl = trimmed;
          changed = true;
        }
      } else {
        res.status(400).json({ error: 'Invalid avatar format.' });
        return;
      }
    }

    if (changed) {
      for (const msg of store.chatMessages) {
        if (msg.userId === user.id) {
          msg.avatarUrl = user.avatarUrl;
          if (!msg.isAdmin) {
            msg.username = user.username;
          }
        }
      }
      for (const bet of store.bets) {
        if (bet.userId === user.id) {
          bet.username = user.username;
          bet.avatarUrl = user.avatarUrl;
        }
      }
      if (store.currentRainRound) {
        for (const p of store.currentRainRound.participants || []) {
          if (p.userId === user.id) p.username = user.username;
        }
        for (const c of store.currentRainRound.claims || []) {
          if (c.userId === user.id) c.username = user.username;
        }
      }
      saveNow();
      await upsertUserDb(user);
      await updateUserReferencesForProfileDb(
        user.id,
        user.username,
        user.avatarUrl,
        Boolean(user.isAdmin && user.email.toLowerCase() === ADMIN_EMAIL && user.authMethod === 'google')
      );
      broadcastProfileUpdated(user.id, user.username, user.avatarUrl);
    }

    res.json({ user: sanitizeUserForClient(user) });
  };

  router.post('/profile', requireAuth, handleUpdateProfile);
  router.patch('/profile', requireAuth, handleUpdateProfile);

  router.post('/profile/theme', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { theme } = (req.body || {}) as { theme?: string };
    user.theme = theme === 'light' ? 'light' : 'dark';
    await upsertUserDb(user);
    res.json({ ok: true, theme: user.theme, user: sanitizeUserForClient(user) });
  });

  router.post('/profile/email-preferences', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { emailPromosEnabled } = (req.body || {}) as { emailPromosEnabled?: boolean };
    if (typeof emailPromosEnabled !== 'boolean') {
      res.status(400).json({ error: 'emailPromosEnabled must be a boolean.' });
      return;
    }
    user.emailPromosEnabled = emailPromosEnabled;
    saveNow();
    await upsertUserDb(user);
    res.json({
      ok: true,
      emailPromosEnabled: user.emailPromosEnabled,
      user: sanitizeUserForClient(user),
    });
  });

  // =======================
  // PROVABLY FAIR SEEDS
  // =======================
  router.post('/fairness/client-seed', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (
      user.activeOriginals
    ) {
      res.status(400).json({ error: 'Finish your active game round before changing client seed.' });
      return;
    }
    if (hasActiveOxSession(user.id)) {
      res.status(400).json({ error: 'Finish your open Ox Originals round before changing client seed.' });
      return;
    }
    const { clientSeed } = req.body as { clientSeed?: string };
    const clean = (clientSeed || '').trim();
    if (clean.length < 3 || clean.length > 64) {
      res.status(400).json({ error: 'Client seed must be 3–64 characters.' });
      return;
    }
    user.fairness.clientSeed = clean;
    saveNow();
    await upsertUserDb(user);
    res.json({ user: sanitizeUserForClient(user) });
  });

  router.post('/fairness/rotate', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const result = await rotateServerSeed(user);
      res.json({
        ...result,
        user: sanitizeUserForClient(user),
        recentBets: store.bets.slice(0, 40),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to rotate seed.' });
    }
  });

  // =======================
  // FIVE PROVABLY FAIR GAMES
  // =======================
  router.post('/games/originals/dice/roll', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { betAmount, mode, target, walletType } = req.body as {
        betAmount: number;
        mode: 'over' | 'under';
        target: number;
        walletType?: WalletType;
      };
      const result = await playOriginalsDice(
        user,
        'USDT',
        Number(betAmount),
        mode,
        Number(target),
        normalizeWalletType(walletType)
      );
      broadcastBet(result.bet);
      res.json({ ...result, user: sanitizeUserForClient(user) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to roll Dice.' });
    }
  });

  // Originals Kit single-shot games: POST /games/originals/<kit-id>/play { betAmount, walletType, params }
  router.post('/games/originals/:kitId/play', requireAuth, async (req: AuthedRequest, res: Response) => {
    const kitId = String(req.params.kitId);
    if (!SINGLE_SHOT_BY_KIT_ID[kitId]) {
      res.status(404).json({ error: 'Unknown originals game.' });
      return;
    }
    try {
      const user = req.authUser!;
      const { betAmount, walletType, params } = req.body as {
        betAmount: number;
        walletType?: WalletType;
        params?: unknown;
      };
      const result = await playOriginalsSingleShot(
        user,
        kitId,
        Number(betAmount),
        params,
        normalizeWalletType(walletType)
      );
      broadcastBet(result.bet);
      res.json({ ...result, user: sanitizeUserForClient(user) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bet failed.' });
    }
  });

  // Batch bets: many identical bets of one game in one request (single-shot games and Dice).
  // POST /games/originals/<kit-id|dice>/batch { betAmount, walletType, params, count, stopLossUsd?, stopProfitUsd? }
  router.post('/games/originals/:kitId/batch', requireAuth, async (req: AuthedRequest, res: Response) => {
    const kitId = String(req.params.kitId);
    if (kitId !== 'dice' && !SINGLE_SHOT_BY_KIT_ID[kitId]) {
      res.status(404).json({ error: 'Batch bets are not available for this game.' });
      return;
    }
    try {
      const user = req.authUser!;
      const b = req.body as {
        betAmount: number;
        walletType?: WalletType;
        params?: unknown;
        count: number;
        stopLossUsd?: number;
        stopProfitUsd?: number;
      };
      const result = await playOriginalsBatch(
        user,
        kitId,
        Number(b.betAmount),
        b.params,
        normalizeWalletType(b.walletType),
        Math.floor(Number(b.count)),
        { stopLossUsd: Number(b.stopLossUsd) || 0, stopProfitUsd: Number(b.stopProfitUsd) || 0 }
      );
      broadcastBet(result.bet);
      res.json({ ...result, user: sanitizeUserForClient(user) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Batch failed.' });
    }
  });

  // Originals Kit stepwise games: start -> step... -> cashout. The round lives on the player record.
  const stepwiseRoute = (
    path: string,
    handler: (user: UserRecord, kitId: string, body: Record<string, any>) => Promise<Record<string, any>>
  ) =>
    router.post(`/games/originals/:kitId/${path}`, requireAuth, async (req: AuthedRequest, res: Response) => {
      const kitId = String(req.params.kitId);
      if (!STEPWISE_BY_KIT_ID[kitId]) {
        res.status(404).json({ error: 'Unknown originals game.' });
        return;
      }
      try {
        const user = req.authUser!;
        const out = await handler(user, kitId, (req.body ?? {}) as Record<string, any>);
        if (out.bet) broadcastBet(out.bet);
        res.json({ ...out, user: sanitizeUserForClient(user) });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Request failed.' });
      }
    });
  stepwiseRoute('start', (user, kitId, b) =>
    startOriginalsRound(user, kitId, Number(b.betAmount), b.params, normalizeWalletType(b.walletType))
  );
  stepwiseRoute('step', (user, kitId, b) => stepOriginalsRound(user, kitId, b.action));
  stepwiseRoute('cashout', (user, kitId) => cashOutOriginalsRound(user, kitId));


  // =======================
  // PVP LUDO (SKILL GAME ZONE)
  // =======================
  router.get('/ludo/lobbies', async (req: AuthedRequest, res: Response) => {
    const token = extractSessionToken(req);
    let activeMatch = null;
    try {
      const resolved = await resolveUserFromToken(token);
      if (resolved) {
        const m = getActiveLudoMatchForUser(resolved.user.id);
        if (m) activeMatch = sanitizeLudoMatchForClient(m);
      }
    } catch {
      // Ignore optional auth resolution error on lobby listing
    }
    res.json({
      lobbies: listLudoLobbySummaries(),
      activeMatch,
    });
  });

  router.get('/ludo/matches/:id', (req: AuthedRequest, res: Response) => {
    const match = getLudoMatchById(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Ludo match not found.' });
      return;
    }
    res.json({ match: sanitizeLudoMatchForClient(match) });
  });

  // =======================
  // FUTURES (main wallet, server-side prices, admin-controlled limits)
  // =======================
  router.get('/futures/state', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await getFuturesStateForUser(req.authUser!));
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load futures state.' });
    }
  });

  router.post('/futures/open', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const position = await openFuturesPosition(user, {
        marketId: String(body.marketId || ''),
        side: body.side === 'short' ? 'short' : body.side === 'long' ? 'long' : ('' as 'long'),
        margin: Number(body.margin),
        leverage: Number(body.leverage),
        takeProfit: body.takeProfit,
        stopLoss: body.stopLoss,
      });
      res.json({ position: sanitizePositionForClient(position), state: await getFuturesStateForUser(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not open position.' });
    }
  });

  router.post('/futures/close/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const position = await closeFuturesPosition(user, String(req.params.id));
      res.json({ position: sanitizePositionForClient(position), state: await getFuturesStateForUser(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not close position.' });
    }
  });

  router.post('/futures/tpsl/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const position = await updateFuturesTpSl(user, String(req.params.id), body.takeProfit, body.stopLoss);
      res.json({ position: sanitizePositionForClient(position), state: await getFuturesStateForUser(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not update TP/SL.' });
    }
  });

  router.post('/ludo/create', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as {
        mode?: 'pvp' | 'bots';
        playerCount?: number;
        stakeUsdt?: number;
        walletType?: string;
      };
      const mode = body.mode === 'pvp' ? 'pvp' : 'bots';
      const playerCountRaw = Number(body.playerCount);
      const playerCount = (playerCountRaw === 2 || playerCountRaw === 3 || playerCountRaw === 4
        ? playerCountRaw
        : 4) as 2 | 3 | 4;
      const stakeUsdt = Number(body.stakeUsdt);
      const walletType = normalizeWalletType(body.walletType);
      const match = await createLudoMatch(user, {
        mode,
        playerCount,
        stakeUsdt,
        walletType,
      });
      res.json({
        match: sanitizeLudoMatchForClient(match),
        lobbies: listLudoLobbySummaries(),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to create Ludo match.',
      });
    }
  });

  router.post('/ludo/join', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { matchId } = (req.body || {}) as { matchId?: string };
      if (!matchId) {
        res.status(400).json({ error: 'Match ID is required.' });
        return;
      }
      const match = await joinLudoMatch(user, matchId);
      res.json({
        match: sanitizeLudoMatchForClient(match),
        lobbies: listLudoLobbySummaries(),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to join Ludo match.',
      });
    }
  });

  router.post('/ludo/leave', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { matchId } = (req.body || {}) as { matchId?: string };
      if (!matchId) {
        res.status(400).json({ error: 'Match ID is required.' });
        return;
      }
      const match = await leaveLudoMatch(user, matchId);
      res.json({
        match: sanitizeLudoMatchForClient(match),
        lobbies: listLudoLobbySummaries(),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to leave Ludo room.',
      });
    }
  });

  router.post('/ludo/roll', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { matchId } = (req.body || {}) as { matchId?: string };
      if (!matchId) {
        res.status(400).json({ error: 'Match ID is required.' });
        return;
      }
      const match = await executeLudoRollForActor(user.id, matchId);
      res.json({
        match: sanitizeLudoMatchForClient(match),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to roll dice.',
      });
    }
  });

  router.post('/ludo/move', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { matchId, tokenId } = (req.body || {}) as { matchId?: string; tokenId?: number };
      if (!matchId || tokenId === undefined) {
        res.status(400).json({ error: 'Match ID and pawn selection are required.' });
        return;
      }
      const match = await executeLudoMoveForActor(user.id, matchId, Number(tokenId));
      res.json({
        match: sanitizeLudoMatchForClient(match),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to move pawn.',
      });
    }
  });

  router.post('/ludo/forfeit', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { matchId } = (req.body || {}) as { matchId?: string };
      if (!matchId) {
        res.status(400).json({ error: 'Match ID is required.' });
        return;
      }
      const match = await forfeitLudoMatch(user, matchId);
      res.json({
        match: sanitizeLudoMatchForClient(match),
        lobbies: listLudoLobbySummaries(),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to forfeit match.',
      });
    }
  });

  // =======================
  // RAIN & CHATROOM
  // =======================
  router.post('/rain/join', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const rainType: RainType =
        (req.body as { rainType?: string } | undefined)?.rainType === 'wager'
          ? 'wager'
          : 'balance';

      if (user.isAdmin) {
        const botResult = joinRainAsRandomBotForAdmin(rainType);
        res.json({
          rainType,
          joinedAsBot: true,
          bot: botResult.bot,
          participantsCount: botResult.participantsCount,
          joined: {
            participant: botResult.participant,
            estimatedUsd: botResult.estimatedUsd,
            estimatedCrypto: botResult.estimatedCrypto,
            currency: botResult.currency,
          },
          user: sanitizeUserForClient(user),
          currentRainRound: store.currentRainRound,
          currentWagerRainRound: store.currentWagerRainRound,
        });
        return;
      }

      if (rainType === 'wager') {
        const joined = joinWagerRainForUser(user);
        res.json({
          rainType: 'wager',
          joined,
          user: sanitizeUserForClient(user),
          currentWagerRainRound: store.currentWagerRainRound,
        });
        return;
      }

      const joined = joinRainForUser(user);
      res.json({
        rainType: 'balance',
        joined,
        user: sanitizeUserForClient(user),
        currentRainRound: store.currentRainRound,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join rain round.' });
    }
  });

  router.post('/rain/wager/join', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      if (user.isAdmin) {
        const botResult = joinRainAsRandomBotForAdmin('wager');
        res.json({
          rainType: 'wager',
          joinedAsBot: true,
          bot: botResult.bot,
          participantsCount: botResult.participantsCount,
          joined: {
            participant: botResult.participant,
            estimatedUsd: botResult.estimatedUsd,
            estimatedCrypto: botResult.estimatedCrypto,
            currency: botResult.currency,
          },
          user: sanitizeUserForClient(user),
          currentWagerRainRound: store.currentWagerRainRound,
        });
        return;
      }
      const joined = joinWagerRainForUser(user);
      res.json({
        rainType: 'wager',
        joined,
        user: sanitizeUserForClient(user),
        currentWagerRainRound: store.currentWagerRainRound,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join wager rain round.' });
    }
  });

  router.post('/rain/claim', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.status(400).json({
      error: 'Manual join required: click "Join Rain" during the live round — payouts distribute automatically to joiners when the round ends.',
    });
  });

  router.get('/cash-codes/mine', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    await sweepExpiredUserCashCodes();
    const mine = (store.cashCodes || [])
      .filter((c) => c.createdByUserId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map(userCodeToClient);
    res.json({ limits: getUserCashCodeLimits(), codes: mine, balance: user.balances.USDT || 0 });
  });

  useSocialDb(() => (isPostgresConfigured() ? createPool() ?? null : null));
  registerSocialRoutes(router, {
    requireAuth,
    getUser: (key) => store.users[key] ?? store.users[store.usernameIndex[key.replace(/^@/, '').toLowerCase()] ?? ''],
    isAdmin: (u) => u.isAdmin && u.email.toLowerCase() === ADMIN_EMAIL && u.authMethod === 'google',
    vipTier: (u) => resolveVipStatus(u.wagerCompletedUsd, u.vipBadgeOverride).tier?.id ?? null,
    ping: (userId) => notifySocial(userId),
    requireAdmin,
    isModerator: isChatModerator,
    setModerator,
    moderatorIds: chatModeratorIds,
    setStreamer: setStreamPermission,
    streamerIds,
    badgesChanged: (userId) => {
      broadcastEvent('badges:update', {});
      notifyUserWalletUpdated(userId);
    },
    badgeInfoChanged: () => broadcastEvent('badge-info:update', {}),
    log: async (actor, action, target) => {
      await appendAdminLog({ adminEmail: actor.email, action, targetUserId: target.id, targetUsername: target.username, reason: 'Set by admin' });
    },
    saveTheme: async (actor, theme) => {
      const current = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
      const next = { ...current, uiTheme: sanitizeUiTheme(theme) };
      store.rainConfig.siteSettings = next;
      await appendAdminLog({
        adminEmail: actor.email,
        action: 'UPDATE_SITE_LOOK',
        targetUserId: actor.id,
        targetUsername: actor.username,
        reason: `Site look saved by @${actor.username} · ${next.uiTheme.elements?.length ?? 0} moved elements · ${next.uiTheme.added?.length ?? 0} added elements · zoom ${next.uiTheme.zoom ?? 100}%`,
      });
      saveNow();
      markAdminSyncNeeded();
      await persistPlatformStateNow();
      broadcastRainState();
      return next;
    },
    notify: (userId, title, message) => {
      const now = Date.now();
      const id = `ntf_social_${now.toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
      notifyUserTransactionEvent(userId, { id, txId: id, type: 'admin', status: 'approved', amount: 0, title, message, createdAt: now });
    },
  });

  setLoanDeps({
    hasBadge: (id) => hasBadge(id, 'degen'),
    log: (entry) => void appendAdminLog(entry).catch((err) => console.error('[loans] admin log failed:', err)),
  });
  registerLoanRoutes(router, { requireAuth, requireAdmin, sanitizeUser: sanitizeUserForClient });
  // Favorites and recently played games for the lobby.
  registerMyGamesRoutes(router, {
    requireAuth,
    betsFor: async (userId) => {
      const mem = store.bets.filter((b) => b.userId === userId);
      const fromDb = isDbLoaded() ? await getUserBetsDb(userId, 100).catch(() => []) : [];
      return [...(fromDb ?? []), ...mem];
    },
  });
  registerPlayerLimitRoutes(router, { requireAuth });
  registerPersonalEmailRoutes(router, {
    requireAdmin,
    log: async (admin, action, reason) => {
      await appendAdminLog({ adminEmail: admin.email, action, reason });
    },
    saveUser: async (user) => {
      saveNow();
      await upsertUserDb(user);
    },
  });

  registerAdminRainRoutes(router, {
    requireAuth,
    requireAdmin,
    log: async (admin, action, reason) => {
      await appendAdminLog({ adminEmail: admin.email, action, reason });
    },
  });

  registerRainJoinRuleRoutes(router, {
    requireAuth,
    requireAdmin,
    log: async (admin, action, reason) => {
      await appendAdminLog({ adminEmail: admin.email, action, reason });
    },
    onChange: () => broadcastEvent('rain-rules:updated', { at: Date.now() }),
  });

  // Mod, support, streamer and dev badge holders get through maintenance like players with a pass.
  letBadgesThroughMaintenance((id) => isChatModerator(id) || hasBadge(id, 'support') || hasBadge(id, 'dev') || streamerIds().includes(id));

  router.get('/tips/limits', (_req: AuthedRequest, res: Response) => {
    res.json(getPlayerTipLimits());
  });

  router.post('/tips/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as { toUserId?: unknown; toUsername?: unknown; amountUsdt?: unknown; note?: unknown };
      const loanBlock = loanBlockReason(user, Math.round(Number(body.amountUsdt) * 100) / 100 || 0);
      if (loanBlock) {
        res.status(403).json({ error: loanBlock });
        return;
      }
      const result = await sendPlayerTip(user, {
        toUserId: typeof body.toUserId === 'string' ? body.toUserId : undefined,
        toUsername: typeof body.toUsername === 'string' ? body.toUsername : undefined,
        amountUsdt: Number(body.amountUsdt),
        note: typeof body.note === 'string' ? body.note : undefined,
      });
      const target = store.users[store.usernameIndex[result.toUsername.toLowerCase()]];
      if (!tipIsPrivate(user.id, target?.id ?? '')) broadcastChatMessage({
        id: `msg-${crypto.randomUUID()}`,
        userId: 'system',
        username: 'SYSTEM',
        type: 'system',
        text: `@${user.username} tipped @${result.toUsername} $${result.amount.toFixed(2)} USDT`,
        meta: { tipAmountUsdt: result.amount, recipientUsername: result.toUsername },
        createdAt: Date.now(),
      });
      res.json({ ok: true, ...result, user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not send tip.' });
    }
  });

  // Any funded player can start their own coin drop in chat; they pay the pot and the joiners share it.
  router.post('/chat/coindrops/create', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as { potUsdt?: unknown; maxParticipants?: unknown; durationMinutes?: unknown; title?: unknown; anonymous?: unknown };
      const drop = await startPlayerCoinDrop(user, {
        potUsdt: Number(body.potUsdt),
        maxParticipants: Number(body.maxParticipants),
        durationMinutes: Number(body.durationMinutes),
        title: typeof body.title === 'string' ? body.title : undefined,
        anonymous: body.anonymous === true,
      });
      res.json({ drop, user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not start the coin drop.' });
    }
  });

  router.get('/affiliate/status', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(getAffiliateStatus(req.authUser!));
  });

  router.post('/affiliate/code', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      setAffiliateCode(user, (req.body || {}).code);
      res.json(getAffiliateStatus(user));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not change code.' });
    }
  });

  router.post('/affiliate/claim', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const result = await claimAffiliate(user);
      res.json({ ...result, status: getAffiliateStatus(user), user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not claim affiliate earnings.' });
    }
  });

  // ---- VIP page: tier progress, weekly/monthly rakeback and any reload the admin gave ----------------
  router.get('/vip/status', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
      const reloads = await listReloadsForUser(user.id);
      res.json({
        tier: vip.tier ? { id: vip.tier.id, label: vip.tier.label } : null,
        nextTier: vip.nextTier ? { id: vip.nextTier.id, label: vip.nextTier.label, thresholdUsd: vip.nextTier.thresholdUsd } : null,
        wagerUsd: vip.wagerUsd,
        progressPct: vip.progressPct,
        remainingUsd: vip.remainingUsd,
        isGranted: vip.isGranted,
        rakeback: getRakebackStatus(user),
        reloads,
        upgradeBonuses: await (async () => {
          const cfg = getVipUpgradeSettings();
          const paid = await paidUpgradeTiers(user.id);
          const gIdx = grantedTierIndex(user);
          return {
            enabled: cfg.enabled,
            grantedLabel: gIdx >= 0 ? VIP_TIERS[gIdx].label : null,
            tiers: VIP_TIERS.map((t) => ({ id: t.id, label: t.label, thresholdUsd: t.thresholdUsd, amountUsd: cfg.amounts[t.id] ?? 0, paid: paid.has(t.id), included: VIP_TIERS.findIndex((x) => x.id === t.id) > gIdx })),
          };
        })(),
      });
    } catch (e) {
      console.error('[vip/status]', e);
      res.status(500).json({ error: 'Could not load VIP status.' });
    }
  });

  // Vault: park Main Wallet money flexibly or locked for 10 minutes to 24 hours.
  router.get('/vault', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const v = await listVault(req.authUser!.id);
      res.json({ ...v, totalUsd: v.open.reduce((s, p) => s + p.amountUsd, 0), minUsd: 1, minLockMinutes: VAULT_MIN_LOCK_MINUTES, maxLockMinutes: VAULT_MAX_LOCK_MINUTES });
    } catch (e) {
      console.error('[vault]', e);
      res.status(500).json({ error: 'Could not load the Vault.' });
    }
  });
  router.post('/vault/deposit', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const b = (req.body || {}) as { amount?: unknown; lockMinutes?: unknown; lockDays?: unknown };
      const position = await depositToVault(user, b.amount, b.lockMinutes, b.lockDays);
      res.json({ position, user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not deposit to the Vault.' });
    }
  });
  router.post('/vault/:id/withdraw', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const r = await withdrawFromVault(user, String(req.params.id));
      res.json({ ...r, user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not withdraw from the Vault.' });
    }
  });

  router.post('/vip/reloads/:id/claim', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const result = await claimVipReload(user, String(req.params.id));
      res.json({ ...result, user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not claim reload.' });
    }
  });

  router.get('/admin/vip-reloads', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    res.json({ reloads: await listRecentReloads(100) });
  });

  // Give a reload to one player, or to everyone currently in a VIP tier.
  router.post('/admin/vip-reloads', requireAdmin, async (req: AuthedRequest, res: Response) => {
    try {
      const b = (req.body || {}) as { userId?: unknown; tier?: unknown; amountUsd?: unknown; wagerMult?: unknown; note?: unknown; expiresInDays?: unknown };
      const amountUsd = Number(Number(b.amountUsd).toFixed(2));
      const wagerMult = Math.max(0, Math.min(100, Number(b.wagerMult) || 0));
      const expiresInDays = Math.max(0, Math.min(365, Math.floor(Number(b.expiresInDays) || 0)));
      if (!Number.isFinite(amountUsd) || amountUsd <= 0 || amountUsd > 10_000) {
        res.status(400).json({ error: 'Amount must be between $0.01 and $10,000.' });
        return;
      }
      let ids: string[] = [];
      let target = '';
      if (typeof b.userId === 'string' && b.userId) {
        const u = store.users[b.userId];
        if (!u || u.isAdmin) {
          res.status(404).json({ error: 'Player not found.' });
          return;
        }
        ids = [u.id];
        target = u.username;
      } else if (isVipTierId(b.tier)) {
        ids = Object.values(store.users)
          .filter((u) => !u.isAdmin && !u.suspended && resolveVipStatus(u.wagerCompletedUsd, u.vipBadgeOverride).tier?.id === b.tier)
          .map((u) => u.id);
        target = `all ${String(b.tier)} VIPs`;
      }
      if (ids.length === 0) {
        res.status(400).json({ error: 'Pick a player, or a VIP tier that has players in it.' });
        return;
      }
      if (ids.length > 2000) {
        res.status(400).json({ error: 'Too many players in that tier for one send.' });
        return;
      }
      const note = typeof b.note === 'string' ? b.note.trim().slice(0, 140) : '';
      const count = await grantVipReloads(ids, { amountUsd, wagerMult, note, expiresInDays });
      // Tell each player where to claim it; the popup and bell offer an "Open VIP" button for these ids.
      const now = Date.now();
      const wagerText = wagerMult > 0 ? ` It goes to your Bonus Wallet with a ${wagerMult}x wager.` : ' It goes to your Main Wallet.';
      for (const id of ids) {
        const nid = `ntf_vipreload_${now.toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
        notifyUserTransactionEvent(id, {
          id: nid,
          txId: nid,
          type: 'admin',
          status: 'approved',
          amount: 0,
          title: 'VIP Reload',
          message: `You have a $${amountUsd.toFixed(2)} VIP Reload to claim in Profile > VIP.${wagerText}`,
          createdAt: now,
        });
      }
      await appendAdminLog({
        adminEmail: req.authUser!.email,
        action: 'vip_reload_grant',
        reason: `VIP reload $${amountUsd.toFixed(2)} (${wagerMult}x wager) to ${target} (${count} player${count === 1 ? '' : 's'})`,
      });
      res.json({ ok: true, count });
    } catch (error) {
      console.error('[admin/vip-reloads]', error);
      res.status(500).json({ error: 'Could not send the reload.' });
    }
  });

  // ---- Referral leaderboard and shareable banner -------------------------------------------------
  router.get('/affiliate/leaderboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const refs = new Map<string, { referrals: number; deposited: number; earnedUsd: number }>();
    for (const u of Object.values(store.users)) {
      const by = u.affiliate?.referredBy;
      if (!by) continue;
      const row = refs.get(by) ?? { referrals: 0, deposited: 0, earnedUsd: 0 };
      row.referrals += 1;
      if (u.affiliate?.firstDepositPaid) row.deposited += 1;
      row.earnedUsd += u.affiliate?.earnedForReferrerUsd ?? 0;
      refs.set(by, row);
    }
    const ranked = [...refs.entries()]
      .map(([id, r]) => ({ id, ...r, username: store.users[id]?.username ?? 'unknown', code: store.users[id]?.affiliate?.code ?? '' }))
      .filter((r) => r.username !== 'unknown')
      .sort((a, b) => b.deposited - a.deposited || b.referrals - a.referrals || b.earnedUsd - a.earnedUsd);
    const top = ranked.slice(0, 20).map((r, i) => ({
      rank: i + 1,
      username: r.username,
      code: r.code,
      referrals: r.referrals,
      deposited: r.deposited,
      earnedUsd: Number(r.earnedUsd.toFixed(2)),
      isMe: r.id === me.id,
    }));
    const myIdx = ranked.findIndex((r) => r.id === me.id);
    res.json({ top, myRank: myIdx >= 0 ? myIdx + 1 : null, total: ranked.length });
  });

  // Public share banner (an image with the HourDrop logo and the player's code).
  router.get('/affiliate/banner/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').replace(/\.svg$/i, '').toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(code)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(renderReferralBannerSvg(code));
  });

  router.get('/rakeback/status', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(getRakebackStatus(req.authUser!));
  });

  router.post('/rakeback/claim', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const period = (req.body || {}).period === 'monthly' ? 'monthly' : 'weekly';
      const result = await claimRakeback(user, period);
      res.json({ ...result, status: getRakebackStatus(user), user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not claim rakeback.' });
    }
  });

  router.post('/cash-codes/create', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as { amountUsdt?: unknown; uses?: unknown; note?: unknown };
      const rec = await createUserCashCode(user, {
        amountUsdt: Number(body.amountUsdt),
        uses: Number(body.uses),
        note: typeof body.note === 'string' ? body.note : undefined,
      });
      res.json({ code: userCodeToClient(rec), user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not create cash code.' });
    }
  });

  router.post('/cash-codes/mine/:id/cancel', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const rec = (store.cashCodes || []).find((c) => c.id === req.params.id && c.createdByUserId === user.id);
      if (!rec) {
        res.status(404).json({ error: 'Cash code not found.' });
        return;
      }
      if (rec.refundedAt) {
        res.status(400).json({ error: 'This code was already refunded.' });
        return;
      }
      const refunded = await refundUserCashCode(rec, 'cancelled');
      res.json({ refunded, code: userCodeToClient(rec), user: sanitizeUserForClient(user) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not cancel cash code.' });
    }
  });

  router.post('/cash-codes/redeem', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.suspended) {
      res.status(403).json({ error: 'Suspended accounts cannot claim cash codes.' });
      return;
    }
    const settings = getSiteSettings();
    if (settings.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
      res.status(503).json({ error: settings.maintenanceMessage || 'Platform maintenance in progress.' });
      return;
    }
    if (!settings.cashCodesEnabled && !user.isAdmin) {
      res.status(403).json({ error: 'Cash Code redemptions are temporarily paused by Admin.' });
      return;
    }

    const rawCode = typeof (req.body as { code?: string })?.code === 'string' ? (req.body as { code?: string }).code! : '';
    const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      res.status(400).json({ error: 'Enter a valid cash code to redeem.' });
      return;
    }

    if (!Array.isArray(store.cashCodes)) store.cashCodes = [];
    const target = store.cashCodes.find((c) => c.code.toUpperCase() === cleanCode);
    if (!target) {
      res.status(404).json({ error: 'Invalid or unknown cash code.' });
      return;
    }
    if (!target.enabled) {
      res.status(400).json({ error: 'This cash code is currently paused or inactive.' });
      return;
    }
    const now = Date.now();
    if (target.expiresAt && now > target.expiresAt) {
      res.status(400).json({ error: 'This cash code has expired.' });
      return;
    }
    if (target.createdByUserId && target.createdByUserId === user.id) {
      res.status(400).json({ error: 'You cannot redeem a cash code you created.' });
      return;
    }
    if (target.refundedAt) {
      res.status(400).json({ error: 'This cash code is no longer available.' });
      return;
    }
    const requiredDeposit = Math.max(0, Number(target.minDepositUsd) || 0);
    if (requiredDeposit > 0 && (user.totalDepositedUsd || 0) + 1e-9 < requiredDeposit) {
      res.status(403).json({
        error: `This code requires at least $${requiredDeposit.toFixed(2)} in total deposits (you have $${(user.totalDepositedUsd || 0).toFixed(2)}).`,
      });
      return;
    }
    const requiredWager = Math.max(0, Number(target.minWagerUsd) || 0);
    if (requiredWager > 0) {
      const windowHours = Math.min(168, Math.max(1, Number(target.minWagerWindowHours) || 24));
      const cutoff = now - windowHours * 3_600_000;
      const minOdd = store.rainConfig.wagerRainMinOdd ?? 1.2;
      const wagered = (Array.isArray(user.wagerLedger) ? user.wagerLedger : [])
        .filter((e) => e && e.at >= cutoff && e.odd + 1e-9 >= minOdd)
        .reduce((sum, e) => sum + Number(e.amountUsd || 0), 0);
      if (wagered + 1e-9 < requiredWager) {
        res.status(403).json({
          error: `This code requires $${requiredWager.toFixed(2)} wagered in the last ${windowHours}h (bets at ${minOdd}x or higher). You have $${wagered.toFixed(2)}.`,
        });
        return;
      }
    }
    if (target.claims.some((cl) => cl.userId === user.id)) {
      res.status(409).json({ error: 'You have already claimed this cash code.' });
      return;
    }
    if (target.claims.length >= target.maxUses) {
      res.status(400).json({ error: 'All claims for this cash code have been redeemed.' });
      return;
    }

    const amountUsdt = roundCrypto('USDT', Math.max(0.01, Number(target.amountUsdt) || 0));
    const wagerMult = Math.max(0, Number(target.wagerMultiplier) || 0);
    const wagerRequiredUsd = Number((amountUsdt * wagerMult).toFixed(4));
    const hasWager = wagerMult > 0 && wagerRequiredUsd > 0;

    if (hasWager) {
      user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amountUsdt);
      addWalletWagerRequirement(user, 'bonus', wagerRequiredUsd);
      const codeCap = Number(target.maxTransferUsd) || 0;
      // Two capped codes: the lower limit applies.
      if (codeCap > 0) user.codeTransferCapUsd = bonusCap(user.codeTransferCapUsd, 0, codeCap);
    } else {
      user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amountUsdt);
    }

    target.claims.unshift({
      userId: user.id,
      username: user.username,
      amountUsdt,
      wagerRequiredUsd,
      claimedAt: now,
    });
    target.updatedAt = now;

    const tx = recordTransaction(
      user.id,
      'airdrop',
      'USDT',
      amountUsdt,
      hasWager
        ? `Cash Code ${target.code} -> Bonus Wallet (+$${amountUsdt.toFixed(2)} USDT · ${wagerMult}x wager $${wagerRequiredUsd.toFixed(2)} @ >=1.2x)`
        : `Cash Code ${target.code} -> Main Wallet (+$${amountUsdt.toFixed(2)} USDT · No wager requirement)`,
      {
        walletType: hasWager ? 'bonus' : 'main',
        status: 'approved',
      }
    );

    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);
    await upsertCashCodeDb(target);
    notifyUserWalletUpdated(user.id);
    notifyUserTransactionEvent(user.id, {
      id: `notif_${crypto.randomUUID().slice(0, 12)}`,
      txId: tx.id,
      type: 'tip',
      status: 'approved',
      amount: amountUsdt,
      message: hasWager
        ? `Cash Code ${target.code} claimed! +$${amountUsdt.toFixed(2)} USDT credited to Bonus Wallet (${wagerMult}x wager).`
        : `Cash Code ${target.code} claimed! +$${amountUsdt.toFixed(2)} USDT credited to Main Wallet (0x wager).`,
      createdAt: now,
    });

    res.json({
      ok: true,
      claimed: {
        code: target.code,
        amountUsdt,
        wagerMultiplier: wagerMult,
        wagerRequiredUsd,
        walletType: hasWager ? 'bonus' : 'main',
      },
      user: sanitizeUserForClient(user),
    });
  });

  // Fixed "zyp ..." commands for everyone. One answer per command every 20 s, so it cannot be used to flood chat.
  const commandAnsweredAt = new Map<string, number>();
  const answerChatCommand = async (command: PublicChatCommand) => {
    const now = Date.now();
    if (now - (commandAnsweredAt.get(command) || 0) < 20_000) return;
    commandAnsweredAt.set(command, now);
    const races = getWagerRaceSummaries();
    const race = races.find((r) => r.status === 'LIVE' && r.endsAt > now);
    const last = races.filter((r) => r.status === 'ENDED').sort((a, b) => b.endsAt - a.endsAt)[0];
    let chatters: { username: string; count: number }[] = [];
    if (command === 'lb') {
      const since = now - 24 * 3_600_000;
      const fromDb = await getTopChattersDb(since).catch((err) => {
        console.error('[chat-command] count failed:', err);
        return null;
      });
      chatters = fromDb || topChatters(store.chatMessages, since);
    }
    postBotChat(
      chatCommandReply(command, {
        now,
        chatters,
        race: race ? { title: race.title, endsAt: race.endsAt, top: race.leaderboard } : null,
        lastRace: last ? { title: last.title, top: last.leaderboard } : null,
        rainOn: !!store.rainConfig.autoRainEnabled,
        nextRainAt: store.nextRainAt,
        games: listChatGames().games.map((g) => CHAT_GAMES[g.game].name),
        duels: openDuelsSummary(),
      })
    );
  };

  router.post('/chat/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const isVerifiedAdmin =
      user.isAdmin && user.email.toLowerCase() === ADMIN_EMAIL && user.authMethod === 'google';

    const timedOut = chatTimeoutMessage(user.id);
    if (timedOut && !isVerifiedAdmin) {
      res.status(403).json({ error: timedOut });
      return;
    }

    if (!getSiteSettings().chatEnabled && !isVerifiedAdmin) {
      res.status(403).json({ error: 'Public chat is temporarily muted by Admin.' });
      return;
    }

    if (user.suspended && !isVerifiedAdmin) {
      res.status(403).json({ error: 'Suspended accounts cannot post in chat.' });
      return;
    }
    const balanceUsd = getUsdValue(user.balances);
    const rainBalance = user.rainBalanceUsdt || 0;
    const bonusBalance = user.bonusBalanceUsdt || 0;
    if (
      !isVerifiedAdmin &&
      !user.hasDeposited &&
      balanceUsd <= 0 &&
      rainBalance <= 0 &&
      bonusBalance <= 0
    ) {
      res.status(403).json({
        error: 'Deposit or hold a funded Main, Rain, or Bonus wallet balance to unlock live chat messaging.',
      });
      return;
    }
    const { text, image } = req.body as { text?: string; image?: string };
    const clean = (text || '').trim();
    // Pictures in live chat are an admin-only feature.
    let chatImageId: string | undefined;
    if (image) {
      if (!isVerifiedAdmin) {
        res.status(403).json({ error: 'Only the admin can send pictures in live chat.' });
        return;
      }
      const pic = parseSupportImage(image);
      if (!pic) {
        res.status(400).json({ error: 'Picture must be a PNG, JPEG or WebP image under 1.5 MB.' });
        return;
      }
      chatImageId = `chat_${crypto.randomUUID().slice(0, 16)}`;
      await insertSupportMediaDb({ id: chatImageId, userId: user.id, mime: pic.mimeType, dataB64: pic.base64, createdAtMs: Date.now() });
    }
    if ((!clean && !chatImageId) || clean.length > 280) {
      res.status(400).json({ error: 'Message must be 1–280 characters.' });
      return;
    }

    // "zyp balance / kyc / wager / vip" show the player's own account, so neither the question nor the answer goes
    // to public chat: only the asker sees the reply.
    {
      const personal = chatImageId ? null : parseChatCommand(clean);
      if (personal && isPersonalCommand(personal)) {
        const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
        res.json({
          privateReply: personalCommandReply(personal, {
            mainUsd: Number(user.balances.USDT) || 0,
            bonusUsd: Number(user.bonusBalanceUsdt) || 0,
            rainUsd: Number(user.rainBalanceUsdt) || 0,
            kycStatus: user.kyc?.status || 'unverified',
            wagerCompletedUsd: Number(user.wagerCompletedUsd) || 0,
            bonusWagerRemainingUsd: Number(user.bonusWagerRemainingUsd) || 0,
            vipTier: vip.tier?.label ?? null,
            nextVipTier: vip.nextTier?.label ?? null,
            usdToNextVip: vip.remainingUsd,
          }),
        });
        return;
      }
    }

    // The admin talking to zyp in live chat: the question and the answer stay private (answer in the admin's own
    // personal chat), so nothing the admin asks about players is ever shown in public.
    if (isVerifiedAdmin && !chatImageId && clean && botMentionedIn(clean) && !parseChatCommand(clean)) {
      handleBotCall(user.email, clean, { kind: 'public' });
      res.json({ privateReply: 'Only you see this: zyp will answer you in the Personal tab, in your own chat.' });
      return;
    }

    // @name tags: only real players count (up to 5), and each tagged player gets a pop-up.
    const mentions: Array<{ userId: string; username: string }> = [];
    for (const m of clean.matchAll(/@([A-Za-z0-9_]{3,20})/g)) {
      const id = store.usernameIndex[m[1].toLowerCase()];
      const target = id ? store.users[id] : undefined;
      if (target && target.id !== user.id && !target.isAdmin && !mentions.some((x) => x.userId === target.id)) {
        mentions.push({ userId: target.id, username: target.username });
        if (mentions.length >= 5) break;
      }
    }

    // Stamp the sender's VIP tier on the message (stored in meta, so it persists without a schema change).
    const senderVip = isVerifiedAdmin
      ? null
      : resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride).tier;
    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      userId: user.id,
      username: isVerifiedAdmin ? 'ADMIN' : user.username,
      avatarUrl: user.avatarUrl,
      isAdmin: isVerifiedAdmin,
      type: 'user' as const,
      text: clean,
      ...(senderVip || chatImageId || mentions.length > 0 || (!isVerifiedAdmin && !user.hasDeposited && !noDepoRemovedByHand(user.id))
        ? {
            meta: {
              ...(senderVip ? { vipTier: senderVip.id } : {}),
              // NO DEPO (no deposit yet) shows next to the name; the badge goes away by itself after the first deposit.
              ...(!isVerifiedAdmin && !user.hasDeposited && !noDepoRemovedByHand(user.id) ? { noDeposit: true } : {}),
              ...(chatImageId ? { imageId: chatImageId } : {}),
              ...(mentions.length > 0 ? { mentions } : {}),
            },
          }
        : {}),
      createdAt: Date.now(),
    };
    broadcastChatMessage(msg);
    // Counts toward the chat activity rule that rains can require (admin messages don't count).
    if (!isVerifiedAdmin) recordChatActivity(user.id);
    // Fixed commands first ("zyp lb" ...). Any other "zyp ..." question goes to public zyp, which has no tools and
    // no player data (server/publicZypCore.ts). The verified admin's own zyp calls were handled above, privately.
    const command = chatImageId ? null : parseChatCommand(clean);
    let zypNote: string | null = null;
    if (command && !isPersonalCommand(command)) {
      void answerChatCommand(command);
    } else if (!isVerifiedAdmin && !chatImageId && clean) {
      const question = publicZypQuestion(clean);
      if (question) zypNote = handlePublicZypCall({ id: user.id, username: user.username }, question);
    }
    // Players with chat Do not disturb on still see the @tag in chat, but get no pop-up or notification.
    for (const t of mentions.filter((x) => !isChatDnd(x.userId))) {
      notifyUserTransactionEvent(t.userId, {
        id: `notif_${crypto.randomUUID().slice(0, 12)}`,
        txId: msg.id,
        type: 'admin',
        status: 'approved',
        amount: 0,
        title: `@${isVerifiedAdmin ? 'ADMIN' : user.username} tagged you in chat`,
        message: clean.slice(0, 120),
        createdAt: Date.now(),
      });
    }

    // Check if the message solves any live trivia round
    let triviaWon: { amountUsdt: number; walletType: 'main' | 'bonus' } | null = null;
    if (!isVerifiedAdmin && Array.isArray(store.triviaDrops)) {
      const nowTs = Date.now();
      for (const t of store.triviaDrops) {
        if (t.status === 'LIVE' && nowTs < t.endsAt && !t.winners.some((w) => w.userId === user.id)) {
          try {
            const triviaRes = submitTriviaAnswerForUser(user, t.id, clean);
            if (triviaRes.correct && triviaRes.amountUsdt && triviaRes.walletType) {
              triviaWon = { amountUsdt: triviaRes.amountUsdt, walletType: triviaRes.walletType };
              break;
            }
          } catch {
            // Ignore closed/full trivia errors during regular chat messages
          }
        }
      }
    }

    res.json({
      message: msg,
      triviaWon,
      user: triviaWon ? sanitizeUserForClient(user) : undefined,
      ...(zypNote ? { privateReply: zypNote } : {}),
    });
  });

  // Share one of the caller's own recent bets into public chat as a compact card.
  const lastBetShareAt = new Map<string, number>();
  // Betting history tabs for the home page table (DB-backed so they are not limited to in-memory bets).
  const mergeBetsById = (fromDb: BetRecord[] | null, fromMem: BetRecord[], limit: number): BetRecord[] => {
    const map = new Map<string, BetRecord>();
    for (const b of fromDb || []) map.set(b.id, b);
    for (const b of fromMem) map.set(b.id, b);
    return [...map.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  };

  router.get('/bets/mine', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const limit = Math.min(500, Math.max(1, Number(req.query['limit']) || 100));
    const before = Number(req.query['before']) || undefined;
    const mem = store.bets.filter((b) => b.userId === user.id && (!before || b.createdAt < before));
    let fromDb: BetRecord[] | null = null;
    if (isDbLoaded()) {
      try {
        fromDb = await getUserBetsDb(user.id, limit, before);
      } catch (err) {
        console.error('[DB] my bets failed, using memory:', err);
      }
    }
    const bets = mergeBetsById(fromDb, mem, limit);
    res.json({ bets, nextBefore: bets.length >= limit ? bets[bets.length - 1].createdAt : null });
  });

  router.get('/bets/feed', async (req: Request, res: Response) => {
    const kind = req.query['type'] === 'lucky' ? 'lucky' : 'high_roller';
    const mem = store.bets.filter((b) => (kind === 'lucky' ? isLuckyWinBet(b) : isHighRollerBet(b)));
    let fromDb: BetRecord[] | null = null;
    if (isDbLoaded()) {
      try {
        fromDb = await getBetsFeedDb(
          kind,
          kind === 'lucky' ? LUCKY_WIN_MIN_MULTIPLIER : HIGH_ROLLER_MIN_BET_USD,
          50
        );
      } catch (err) {
        console.error('[DB] bets feed failed, using memory:', err);
      }
    }
    res.json({ bets: mergeBetsById(fromDb, mem, 50) });
  });

  // Bet ID lookup: anyone (signed in or not) can paste a bet id and see the bet with its fairness proof.
  const allowBetLookup = createRateLimiter(10, 0.5);
  router.get('/bets/lookup', async (req: Request, res: Response) => {
    const clientKey = clientIp(req as unknown as { headers: Record<string, unknown>; ip?: string }) || 'unknown';
    if (!allowBetLookup(clientKey)) {
      res.set('Retry-After', '5').status(429).json({ error: 'Too many lookups. Wait a few seconds and try again.' });
      return;
    }
    const query = parseBetLookupInput(req.query['id']);
    if (!query) {
      res.status(400).json({ error: 'Paste a bet ID, like #1A2B3C4D or bet_1a2b3c4d5e6f78.' });
      return;
    }
    let fromDb: BetRecord[] | null = null;
    if (isDbLoaded()) {
      try {
        if (query.kind === 'full') {
          const one = await getBetByIdDb(query.id);
          fromDb = one ? [one] : [];
        } else {
          const { lo, hi } = rangeForPrefix(query.prefix);
          fromDb = await findBetsByIdRangeDb(lo, hi, 5);
        }
      } catch (err) {
        console.error('[DB] bet lookup failed, using memory:', err);
      }
    }
    const matches = uniqueMatches([store.bets, fromDb], query);
    if (matches.length === 0) {
      res.status(404).json({ error: 'No bet found with that ID.' });
      return;
    }
    if (matches.length > 1) {
      res.status(409).json({ error: 'More than one bet starts with that short ID. Paste the full bet ID instead.' });
      return;
    }
    const bet = matches[0];
    let viewer: { id: string; isAdmin: boolean } | null = null;
    try {
      const resolved = await resolveUserFromToken(extractSessionToken(req));
      if (resolved) viewer = { id: resolved.user.id, isAdmin: Boolean(resolved.user.isAdmin) };
    } catch {
      // Looking up a bet does not need a session.
    }
    const hidePlayer = isIncognito(bet.userId) && !(viewer && (viewer.isAdmin || viewer.id === bet.userId));
    res.set('Cache-Control', 'no-store');
    res.json({ bet: publicBetView(bet, { hidePlayer }) });
  });

  router.post('/chat/share-bet', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const isVerifiedAdmin =
      user.isAdmin && user.email.toLowerCase() === ADMIN_EMAIL && user.authMethod === 'google';

    const timedOut = chatTimeoutMessage(user.id);
    if (timedOut && !isVerifiedAdmin) {
      res.status(403).json({ error: timedOut });
      return;
    }

    if (!getSiteSettings().chatEnabled && !isVerifiedAdmin) {
      res.status(403).json({ error: 'Public chat is temporarily muted by Admin.' });
      return;
    }
    if (user.suspended && !isVerifiedAdmin) {
      res.status(403).json({ error: 'Suspended accounts cannot post in chat.' });
      return;
    }

    const { betId } = req.body as { betId?: unknown };
    if (typeof betId !== 'string' || !betId.trim() || betId.length > 80) {
      res.status(400).json({ error: 'Choose a bet to share.' });
      return;
    }

    const now = Date.now();
    const last = lastBetShareAt.get(user.id) || 0;
    if (now - last < 3000) {
      res.status(429).json({ error: 'Slow down — wait a few seconds before sharing another bet.' });
      return;
    }

    // Ownership check: only the player who placed the bet can share it.
    let bet = store.bets.find((b) => b.id === betId.trim());
    if (!bet && isDbLoaded()) {
      bet = (await getBetByIdDb(betId.trim()).catch(() => null)) ?? undefined;
    }
    if (!bet || bet.userId !== user.id) {
      res.status(404).json({ error: 'Bet not found. Only your own recent bets can be shared.' });
      return;
    }
    if (store.chatMessages.some((m) => (m.meta?.['sharedBet'] as { betId?: string } | undefined)?.betId === bet.id)) {
      res.status(409).json({ error: 'This bet has already been shared in chat.' });
      return;
    }
    lastBetShareAt.set(user.id, now);
    if (lastBetShareAt.size > 5000) {
      for (const [uid, at] of lastBetShareAt) {
        if (now - at > 60_000) lastBetShareAt.delete(uid);
      }
    }

    const sharedBet: SharedBetMeta = {
      betId: bet.id,
      placedBy: bet.username,
      game: bet.game,
      multiplier: Number(bet.multiplier.toFixed(4)),
      betUsd: Number(bet.betUsd.toFixed(2)),
      payoutUsd: Number(bet.payoutUsd.toFixed(2)),
      won: bet.won,
      placedAt: bet.createdAt,
    };
    const senderVip = isVerifiedAdmin
      ? null
      : resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride).tier;
    const msg: ChatMessage = {
      id: `msg-${crypto.randomUUID()}`,
      userId: user.id,
      username: isVerifiedAdmin ? 'ADMIN' : user.username,
      avatarUrl: user.avatarUrl,
      isAdmin: isVerifiedAdmin,
      type: 'user',
      text: `Shared bet ${shortBetId(bet.id)}: ${gameDisplayName(bet.game)} ${formatMultiplier(bet.multiplier)}`,
      meta: { sharedBet, ...(senderVip ? { vipTier: senderVip.id } : {}), ...(!isVerifiedAdmin && !user.hasDeposited && !noDepoRemovedByHand(user.id) ? { noDeposit: true } : {}) },
      createdAt: now,
    };
    broadcastChatMessage(msg);
    res.json({ ok: true, message: msg });
  });

  router.post('/chat/coindrops/:dropId/join', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const result = joinCoinDropForUser(user, req.params.dropId);
      res.json({
        ...result,
        drop: sanitizeCoinDropForClient(result.drop, user.id),
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to join coin drop.',
      });
    }
  });

  // Player-vs-player duels started from the chat menu.
  registerChatDuelRoutes(router, { requireAuth, extraGate: (u, usd) => playLimitBlock(u, usd), sanitizeUser: sanitizeUserForClient });

  router.get('/chat/games', (_req: AuthedRequest, res: Response) => {
    res.json(listChatGames());
  });

  router.post('/chat/games/:gameId/join', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const ip = clientIp(req as unknown as { headers: Record<string, unknown>; ip?: string });
      res.json({ game: joinChatGame(req.authUser!, req.params.gameId, (req.body as { option?: number })?.option, ip) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join.' });
    }
  });

  router.post('/chat/trivia/:triviaId/answer', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { answer } = req.body as { answer?: string };
      const result = submitTriviaAnswerForUser(user, req.params.triviaId, answer || '');
      res.json({
        ...result,
        user: sanitizeUserForClient(user),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to submit trivia answer.',
      });
    }
  });

  // =======================
  // PRIVATE SUPPORT CHAT (1-ON-1 USER <-> SUPPORT/ADMIN)
  // =======================
  router.get('/support/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const messages = (store.supportMessages || [])
      .filter((m) => m.userId === user.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    const unreadCount = messages.filter((m) => m.senderRole === 'admin' && !m.readByUser).length;
    res.json({ messages, unreadCount });
  });

  router.post('/support/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { text, image, file } = req.body as { text?: string; image?: string; file?: unknown };
    const clean = (text || '').trim();
    const doc = file ? parseSupportFile(file) : null;
    if (file && !doc) {
      res.status(400).json({ error: 'File must be a PDF, TXT, CSV, DOC(X), XLS(X) or ZIP under 3 MB.' });
      return;
    }
    const pic = !doc && image ? parseSupportImage(image) : null;
    if (image && !doc && !pic) {
      res.status(400).json({ error: 'Picture must be a PNG, JPEG or WebP image under 1.5 MB.' });
      return;
    }
    if ((!clean && !pic && !doc) || clean.length > 500) {
      res.status(400).json({ error: 'Send a message of 1–500 characters, a picture or a file.' });
      return;
    }
    let mediaId: string | undefined;
    if (doc) {
      mediaId = `med_${crypto.randomUUID().slice(0, 16)}`;
      await insertSupportMediaDb({ id: mediaId, userId: user.id, mime: doc.mimeTag, dataB64: doc.base64, createdAtMs: Date.now() });
    } else if (pic) {
      mediaId = `med_${crypto.randomUUID().slice(0, 16)}`;
      await insertSupportMediaDb({ id: mediaId, userId: user.id, mime: pic.mimeType, dataB64: pic.base64, createdAtMs: Date.now() });
    }
    const msg: SupportMessage = {
      id: `sup_${crypto.randomUUID().slice(0, 12)}`,
      userId: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      senderRole: 'user',
      senderName: user.username,
      text: clean,
      mediaId,
      mediaMime: doc?.mimeTag ?? pic?.mimeType,
      readByAdmin: false,
      readByUser: true,
      createdAt: Date.now(),
    };
    store.supportMessages.push(msg);
    if (store.supportMessages.length > 1500) {
      store.supportMessages.splice(0, store.supportMessages.length - 1500);
    }
    saveNow();
    await upsertSupportMessageDb(msg);
    pushToAdmin('messages', `Message from ${user.username}`, clean || '(picture)', { screen: 'chats', userId: user.id });
    sendSupportMessageWs(user.id, msg);
    res.json({ message: msg });
    // Only the verified admin can call the assistant by name; for anyone else this is ignored.
    if (
      clean &&
      user.isAdmin &&
      user.email.toLowerCase() === ADMIN_EMAIL &&
      user.authMethod === 'google' &&
      botMentionedIn(clean)
    ) {
      handleBotCall(user.email, clean, { kind: 'own_thread', adminUserId: user.id });
    }
  });

  // Chat pictures: only the player the thread belongs to, or the admin, may view them.
  router.get('/support/media/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    try {
      const media = await getSupportMediaDb(String(req.params.id || ''));
      const isAdmin = Boolean(user.isAdmin && user.email.toLowerCase() === ADMIN_EMAIL && user.authMethod === 'google');
      if (!media || (media.userId !== user.id && !isAdmin)) {
        res.status(404).json({ error: 'Picture not found.' });
        return;
      }
      const { mime, name } = splitMediaMime(media.mime);
      res.setHeader('Content-Type', mime);
      if (name) res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(media.dataB64, 'base64'));
    } catch {
      res.status(500).json({ error: 'Could not load the picture.' });
    }
  });

  // Pictures the admin posts in live chat are visible to every signed-in player (ids start with chat_).
  router.get('/chat/media/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '');
    if (!id.startsWith('chat_')) {
      res.status(404).json({ error: 'Picture not found.' });
      return;
    }
    try {
      const media = await getSupportMediaDb(id);
      if (!media) {
        res.status(404).json({ error: 'Picture not found.' });
        return;
      }
      res.setHeader('Content-Type', media.mime);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(media.dataB64, 'base64'));
    } catch {
      res.status(500).json({ error: 'Could not load the picture.' });
    }
  });

  router.post('/support/read', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    let updated = false;
    for (const m of store.supportMessages || []) {
      if (m.userId === user.id && !m.readByUser) {
        m.readByUser = true;
        updated = true;
      }
    }
    if (updated) {
      saveNow();
      await markSupportReadByUserDb(user.id);
    }
    res.json({ ok: true });
  });

  // =======================
  // ADMIN OPERATIONS CONSOLE (admin Google Sign-In only)
  // =======================
  // Older deposit / withdrawal requests, straight from the database (admin "Load older").
  router.get('/admin/wallet-requests', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const before = Number(req.query.before);
    const type = req.query.type === 'deposit' || req.query.type === 'withdrawal' ? req.query.type : null;
    const rows =
      (await getWalletRequestsDb({
        limit: Math.min(500, Math.max(1, Number(req.query.limit) || 200)),
        beforeMs: Number.isFinite(before) && before > 0 ? before : undefined,
        types: type ? [type] : undefined,
      })) ??
      store.transactions
        .filter((t) => (t.type === 'deposit' || t.type === 'withdrawal') && (!type || t.type === type) && (!(before > 0) || t.createdAt < before))
        .slice(0, 200);
    res.json({
      requests: rows.map((t) => {
        const owner = store.users[t.userId];
        return { ...t, status: t.status || 'approved', username: owner?.username || 'Unknown', email: owner?.email || '' };
      }),
    });
  });

  router.get('/admin/overview', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const usersList = Object.values(store.users).map((u) => {
      const totalBalanceUsd = getUsdValue(u.balances);
      const rainBalanceUsdt = Math.max(0, roundCrypto('USDT', u.rainBalanceUsdt || 0));
      const bonusBalanceUsdt = Math.max(0, roundCrypto('USDT', u.bonusBalanceUsdt || 0));
      const userTxs = store.transactions.filter((t) => t.userId === u.id);
      const totalWithdrawnUsd = userTxs
        .filter((t) => t.type === 'withdrawal' && t.status === 'approved')
        .reduce((sum, t) => sum + Math.abs(t.usdValue || t.amount || 0), 0);
      const pendingTxCount = userTxs.filter((t) => t.status === 'pending').length;
      const userBets = store.bets.filter((b) => b.userId === u.id);
      return {
        id: u.id,
        username: u.username,
        avatarUrl: u.avatarUrl,
        email: u.email,
        authMethod: u.authMethod,
        firebaseUid: u.firebaseUid,
        isAdmin: u.isAdmin,
        suspended: u.suspended,
        suspensionReason: u.suspensionReason,
        balances: u.balances,
        rainBalanceUsdt,
        bonusBalanceUsdt,
        depositAddresses: u.depositAddresses,
        totalBalanceUsd,
        totalDepositedUsd: u.totalDepositedUsd,
        totalWithdrawnUsd: Number(totalWithdrawnUsd.toFixed(4)),
        pendingTxCount,
        totalTxCount: userTxs.length,
        totalBetsCount: userBets.length,
        hasDeposited: u.hasDeposited,
        rainWagerRemainingUsd: Number((u.rainWagerRemainingUsd || 0).toFixed(4)),
        rainWagerTargetUsd: Number((u.rainWagerTargetUsd || 0).toFixed(4)),
        bonusWagerRemainingUsd: Number((u.bonusWagerRemainingUsd || 0).toFixed(4)),
        bonusWagerTargetUsd: Number((u.bonusWagerTargetUsd || 0).toFixed(4)),
        bonusTransferCapUsd: bonusCap(u.bonusTransferCapUsd, 0, u.codeTransferCapUsd),
        wagerRemainingUsd: Number((u.rainWagerRemainingUsd || 0).toFixed(4)),
        wagerCompletedUsd: Number((u.wagerCompletedUsd || 0).toFixed(4)),
        rainBypassRequirements: Boolean(u.rainBypassRequirements),
        rainBypassUntil: u.rainBypassUntil,
        wagerMilestones: Array.isArray(u.wagerMilestones) ? u.wagerMilestones.slice(0, 40) : [],
        vipBadgeOverride: u.vipBadgeOverride,
        clientSeed: u.fairness?.clientSeed || '',
        rainEligible:
          !u.suspended &&
          (Boolean(u.rainBypassRequirements) || totalBalanceUsd >= store.rainConfig.minBalanceUsd),
        kycStatus: u.kyc.status,
        kyc: {
          status: u.kyc.status,
          fullName: u.kyc.fullName,
          country: u.kyc.country,
          documentType: u.kyc.documentType,
          documentNumberMasked: u.kyc.documentNumberMasked,
          submittedAt: u.kyc.submittedAt,
          verifiedAt: u.kyc.verifiedAt,
          rejectionReason: u.kyc.rejectionReason,
        },
        twoFactorEnabled: u.twoFactor.enabled,
        emailPromosEnabled: u.emailPromosEnabled !== false,
        createdAt: u.createdAt,
        lastActiveAt: u.lastActiveAt,
      };
    });

    const totalDepositsUsd = usersList.reduce((sum, u) => sum + u.totalDepositedUsd, 0);
    const activeRainEligibleCount = usersList.filter((u) => u.rainEligible).length;
    const kycVerifiedCount = usersList.filter((u) => u.kycStatus === 'verified').length;
    const twoFactorCount = usersList.filter((u) => u.twoFactorEnabled).length;

    // Memory only holds the latest 2,500 transactions, so older deposit/withdrawal requests (still visible
    // to players, who read from Postgres) would vanish here. Merge in the database copy.
    const depWdById = new Map<string, TransactionRecord>();
    for (const t of store.transactions) {
      if (t.type === 'deposit' || t.type === 'withdrawal') depWdById.set(t.id, t);
    }
    try {
      const [dbPending, dbRecent] = await Promise.all([
        getWalletRequestsDb({ limit: 1000, pendingOnly: true }),
        getWalletRequestsDb({ limit: 400 }),
      ]);
      for (const t of [...(dbPending || []), ...(dbRecent || [])]) {
        if (!depWdById.has(t.id)) depWdById.set(t.id, t);
      }
    } catch (err) {
      console.error('[admin] wallet request history from database failed, using memory:', (err as Error)?.message);
    }
    const allDepWd = [...depWdById.values()].sort((a, b) => b.createdAt - a.createdAt);
    const pendingDepWd = allDepWd.filter((t) => t.status === 'pending');
    const reviewedDepWd = allDepWd.filter((t) => t.status !== 'pending').slice(0, 400);
    const walletRequests = [...pendingDepWd, ...reviewedDepWd].map((t) => {
      const owner = store.users[t.userId];
      return {
        ...t,
        status: t.status || 'approved',
        username: owner?.username || 'Unknown',
        email: owner?.email || '',
      };
    });

    const allTransactions = store.transactions.slice(0, 250).map((t) => {
      const owner = store.users[t.userId];
      return {
        ...t,
        status: t.status || 'approved',
        username: owner?.username || 'Unknown',
        email: owner?.email || '',
      };
    });

    const supportUnreadCount = (store.supportMessages || []).filter(
      (m) => m.senderRole === 'user' && !m.readByAdmin
    ).length;

    res.json({
      metrics: {
        totalUsers: usersList.length,
        totalDepositsUsd,
        activeRainEligibleCount,
        kycVerifiedCount,
        twoFactorCount,
        pendingRequestsCount: pendingDepWd.length,
        supportUnreadCount,
      },
      users: usersList.sort((a, b) => b.createdAt - a.createdAt),
      walletRequests,
      allTransactions,
      bots: Object.values(store.bots || {})
        .map((b) => ({
          ...b,
          avatarUrl: b.avatarUrl || pickRandomBotAvatar(),
        }))
        .sort((a, b) => b.createdAt - a.createdAt),
      rainConfig: store.rainConfig,
      siteSettings: getSiteSettings(),
      promoBanners: store.promoBanners,
      depositCurrencies: store.depositCurrencies,
      cashCodes: store.cashCodes || [],
      // Admin sees who really started each player drop, anonymous ones included.
      coinDrops: (store.coinDrops || []).slice(0, 20).map((d) =>
        d.createdBy.startsWith('user:') ? { ...d, hostUsername: store.users[d.createdBy.slice(5)]?.username } : d
      ),
      triviaDrops: (store.triviaDrops || []).slice(0, 20),
      wagerRaces: getWagerRaceSummaries(),
      currentRainRound: store.currentRainRound,
      nextRainAt: store.nextRainAt,
      currentWagerRainRound: store.currentWagerRainRound,
      nextWagerRainAt: store.nextWagerRainAt,
      wagerRainHistory: (store.wagerRainHistory || []).slice(0, 10),
      pinnedChatMessageId: store.pinnedChatMessageId || null,
      adminLogs: store.adminLogs.slice(0, 60),
    });
  });

  router.post('/admin/users/:userId/balance', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { userId } = req.params;
    const target = store.users[userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { walletType, mode, amount, requiredWagerUsd, maxTransferUsd, reason } = req.body as {
      walletType?: WalletType;
      mode?: 'credit' | 'debit';
      amount?: number;
      requiredWagerUsd?: number;
      maxTransferUsd?: number;
      reason?: string;
    };

    const targetWallet: WalletType =
      walletType === 'bonus' ? 'bonus' : walletType === 'rain' ? 'rain' : 'main';
    const walletLabelName =
      targetWallet === 'bonus'
        ? 'Bonus Wallet'
        : targetWallet === 'rain'
          ? 'Rain Wallet'
          : 'Main Wallet';
    const currency: Currency = 'USDT';

    if (mode !== 'credit' && mode !== 'debit') {
      res.status(400).json({ error: 'Mode must be credit or debit.' });
      return;
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Amount must be positive.' });
      return;
    }
    const cleanWagerUsd =
      mode === 'credit' &&
      (targetWallet === 'bonus' || targetWallet === 'rain') &&
      typeof requiredWagerUsd === 'number' &&
      Number.isFinite(requiredWagerUsd)
        ? Math.max(0, Number(requiredWagerUsd))
        : 0;
    if (cleanWagerUsd > 10_000_000) {
      res.status(400).json({ error: 'Required wager amount is too large.' });
      return;
    }
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 3) {
      res.status(400).json({ error: 'An audit reason is required.' });
      return;
    }

    let createdTx: TransactionRecord;
    const cleanAmt = roundCrypto(currency, amount);
    if (mode === 'debit') {
      const currentBal =
        targetWallet === 'bonus'
          ? target.bonusBalanceUsdt || 0
          : targetWallet === 'rain'
            ? target.rainBalanceUsdt || 0
            : target.balances.USDT || 0;
      if (currentBal + 1e-12 < cleanAmt) {
        res.status(400).json({
          error: `User has insufficient ${walletLabelName} balance to debit.`,
        });
        return;
      }
      if (targetWallet === 'bonus') {
        target.bonusBalanceUsdt = roundCrypto(currency, currentBal - cleanAmt);
        if (target.bonusBalanceUsdt < 0.01) {
          target.bonusWagerRemainingUsd = 0;
          target.bonusWagerTargetUsd = 0;
        }
      } else if (targetWallet === 'rain') {
        target.rainBalanceUsdt = roundCrypto(currency, currentBal - cleanAmt);
        if (target.rainBalanceUsdt < 0.01) {
          target.rainWagerRemainingUsd = 0;
          target.rainWagerTargetUsd = 0;
        }
      } else {
        target.balances.USDT = roundCrypto(currency, currentBal - cleanAmt);
      }
      createdTx = recordTransaction(
        target.id,
        'admin_adjustment',
        currency,
        -cleanAmt,
        `Admin ${walletLabelName} debit: ${cleanReason}`,
        { walletType: targetWallet }
      );
    } else {
      if (targetWallet === 'bonus') {
        target.bonusBalanceUsdt = roundCrypto(currency, (target.bonusBalanceUsdt || 0) + cleanAmt);
        if (cleanWagerUsd > 0) {
          addWalletWagerRequirement(target, 'bonus', cleanWagerUsd);
        }
        if (typeof maxTransferUsd === 'number' && Number.isFinite(maxTransferUsd) && maxTransferUsd >= 0 && maxTransferUsd <= 10_000_000) {
          target.bonusTransferCapUsd = Number(maxTransferUsd.toFixed(2));
          target.codeTransferCapUsd = 0;
        }
      } else if (targetWallet === 'rain') {
        target.rainBalanceUsdt = roundCrypto(currency, (target.rainBalanceUsdt || 0) + cleanAmt);
        if (cleanWagerUsd > 0) {
          addWalletWagerRequirement(target, 'rain', cleanWagerUsd);
        }
      } else {
        target.balances.USDT = roundCrypto(currency, (target.balances.USDT || 0) + cleanAmt);
      }
      createdTx = recordTransaction(
        target.id,
        'admin_adjustment',
        currency,
        cleanAmt,
        `Admin ${walletLabelName} credit: ${cleanReason}${cleanWagerUsd > 0 ? ` (${walletLabelName} wager: $${cleanWagerUsd.toFixed(2)} @ ≥1.2x)` : ''}`,
        { walletType: targetWallet }
      );
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: `${mode.toUpperCase()} ${cleanAmt} USDT (${targetWallet.toUpperCase()})${cleanWagerUsd > 0 ? ` (+$${cleanWagerUsd.toFixed(2)} WAGER)` : ''}`,
      targetUserId: target.id,
      targetUsername: target.username,
      reason: cleanReason,
    });
    saveNow();
    await upsertUserDb(target);
    await upsertTransactionDb(createdTx);
    notifyUserWalletUpdated(target.id);

    res.json({ ok: true });
  });

  router.post('/admin/users/:userId/bonus-cap', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const target = store.users[req.params.userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const raw = Number((req.body as { capUsd?: number } | undefined)?.capUsd);
    if (!Number.isFinite(raw) || raw < 0 || raw > 10_000_000) {
      res.status(400).json({ error: 'Cap must be between 0 and 10,000,000 (0 = use the site default).' });
      return;
    }
    const cap = Number(raw.toFixed(2));
    target.bonusTransferCapUsd = cap;
    target.codeTransferCapUsd = 0;
    await appendAdminLog({
      adminEmail: admin.email,
      action: cap > 0 ? `SET BONUS MAX TRANSFER $${cap}` : 'CLEAR BONUS MAX TRANSFER (site default)',
      targetUserId: target.id,
      targetUsername: target.username,
      reason: 'Admin set max Bonus Wallet transfer',
    });
    saveNow();
    await upsertUserDb(target);
    notifyUserWalletUpdated(target.id);
    res.json({ ok: true, capUsd: cap });
  });

  router.get('/admin/kyc-documents', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    try {
      const ids = new Set([...(await listKycDocumentUserIdsDb()), ...Object.values(store.users).filter((u) => u.kyc.aegtRef).map((u) => u.id)]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        users: [...ids].flatMap((id) => {
          const u = store.users[id];
          if (!u) return [];
          const { fullName, country, dateOfBirth, documentType, documentNumberMasked, status } = u.kyc;
          return [{ id, username: u.username, fullName, country, dateOfBirth, documentType, documentNumberMasked, status }];
        }),
      });
    } catch (err) {
      console.error('[KYC] Unable to list stored documents:', err instanceof Error ? err.message : err);
      res.status(503).json({ error: 'Unable to list KYC documents.' });
    }
  });

  router.get('/admin/users/:userId/kyc-documents', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const target = store.users[req.params.userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.kyc.aegtRef) {
      const note = await aegtNote(target.id, 'level_1');
      res.json({ warnings: note ? [note] : [], front: null, back: null });
      return;
    }
    let kyc: Awaited<ReturnType<typeof getKycWithDocumentsDb>>;
    try {
      kyc = await getKycWithDocumentsDb(target.id);
    } catch {
      res.status(503).json({ error: 'Unable to load KYC documents.' });
      return;
    }
    if (!kyc?.frontDocumentEncrypted || !kyc.frontDocumentMimeType) {
      res.status(404).json({ error: 'No KYC documents are available for this user.' });
      return;
    }

    try {
      const front = decryptKycDocument(kyc.frontDocumentEncrypted);
      const back =
        kyc.backDocumentEncrypted && kyc.backDocumentMimeType
          ? {
              mimeType: kyc.backDocumentMimeType,
              dataUrl: `data:${kyc.backDocumentMimeType};base64,${decryptKycDocument(
                kyc.backDocumentEncrypted
              ).toString('base64')}`,
            }
          : null;
      const warnings = imageWarnings(front).map((w) => `Front: ${w}`);
      const aegt = await aegtNote(target.id, 'level_1');
      if (aegt) warnings.unshift(aegt);
      if (back) warnings.push(...imageWarnings(Buffer.from(back.dataUrl.split(',')[1], 'base64')).map((w) => `Back: ${w}`));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        warnings,
        front: {
          mimeType: kyc.frontDocumentMimeType,
          dataUrl: `data:${kyc.frontDocumentMimeType};base64,${front.toString('base64')}`,
        },
        back,
      });
    } catch (err) {
      console.error(`[KYC] Unable to decrypt documents for user ${target.id}:`, err);
      res.status(503).json({ error: 'KYC documents cannot be decrypted with current server configuration.' });
    }
  });

  router.post('/admin/users/:userId/kyc', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { userId } = req.params;
    const target = store.users[userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { status, reason } = req.body as { status?: KycStatus; reason?: string };
    if (!status || !['unverified', 'pending', 'verified', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid KYC status.' });
      return;
    }
    const cleanReason = (reason || 'Admin override').trim();

    target.kyc.status = status;
    if (status === 'verified') {
      target.kyc.verifiedAt = Date.now();
      target.kyc.rejectionReason = undefined;
    } else if (status === 'rejected') {
      target.kyc.rejectionReason = cleanReason;
    } else {
      target.kyc.rejectionReason = undefined;
      target.kyc.verifiedAt = undefined;
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: `KYC -> ${status.toUpperCase()}`,
      targetUserId: target.id,
      targetUsername: target.username,
      reason: cleanReason,
    });
    saveNow();
    await upsertUserDb(target);

    res.json({ ok: true });
  });

  router.post('/admin/users/:userId/suspend', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { userId } = req.params;
    const target = store.users[userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.email.toLowerCase() === ADMIN_EMAIL) {
      res.status(400).json({ error: 'Cannot suspend the primary admin account.' });
      return;
    }
    const { suspended, reason } = req.body as { suspended?: boolean; reason?: string };
    const cleanReason = (reason || (suspended ? 'Suspended by admin' : 'Restored by admin')).trim();
    target.suspended = Boolean(suspended);
    target.suspensionReason = suspended ? cleanReason : undefined;

    await appendAdminLog({
      adminEmail: admin.email,
      action: suspended ? 'SUSPEND_USER' : 'RESTORE_USER',
      targetUserId: target.id,
      targetUsername: target.username,
      reason: cleanReason,
    });
    saveNow();
    await upsertUserDb(target);

    res.json({ ok: true });
  });

  router.post(
    '/admin/users/:userId/deposit-addresses',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const { userId } = req.params;
      const target = store.users[userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const { erc20Address, bep20Address } = req.body as {
        erc20Address?: string;
        bep20Address?: string;
      };

      const nextErc20 = (erc20Address ?? target.depositAddresses.ERC20).trim();
      const nextBep20 = (bep20Address ?? target.depositAddresses.BEP20).trim();

      if (
        nextErc20.length < 10 ||
        nextErc20.length > 140 ||
        nextBep20.length < 10 ||
        nextBep20.length > 140
      ) {
        res.status(400).json({
          error: 'Each USDT deposit address (ERC20, BEP20) must be between 10 and 140 characters.',
        });
        return;
      }

      target.depositAddresses = {
        ERC20: nextErc20,
        BEP20: nextBep20,
      };

      await appendAdminLog({
        adminEmail: admin.email,
        action: 'SET_DEPOSIT_ADDRESSES',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: `ERC20 ${nextErc20.slice(0, 10)}... · BEP20 ${nextBep20.slice(0, 10)}...`,
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      res.json({ depositAddresses: target.depositAddresses });
    }
  );

  // Admin: Allow user to join rains without any requirements
  router.post(
    '/admin/users/:userId/rain-bypass',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const { userId } = req.params;
      const target = store.users[userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const { enabled, bypass, minutes } = (req.body || {}) as { enabled?: boolean; bypass?: boolean; minutes?: number };
      const problem = setRainBypass(target, Boolean(enabled ?? bypass), minutes, Date.now());
      if (problem) {
        res.status(400).json({ error: problem });
        return;
      }

      await appendAdminLog({
        adminEmail: admin.email,
        action: target.rainBypassRequirements ? 'ENABLE_RAIN_BYPASS' : 'DISABLE_RAIN_BYPASS',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: target.rainBypassRequirements
          ? `Allowed to join Balance Rain, Wager Rain, and Coin Drops without requirements${target.rainBypassUntil ? ` until ${new Date(target.rainBypassUntil).toISOString()}` : ''}`
          : 'Restored standard rain eligibility requirements',
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      res.json({ ok: true, rainBypassRequirements: target.rainBypassRequirements, rainBypassUntil: target.rainBypassUntil ?? null });
    }
  );

  // Admin: Adjust user wager (add or remove qualified total wager, bonus wager requirement, or rain wager requirement)
  const handleAdminAdjustUserWager = async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { userId } = req.params;
    const target = store.users[userId];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { amountUsd, odd, reason, mode, wagerTarget } = (req.body || {}) as {
      amountUsd?: number;
      odd?: number;
      reason?: string;
      mode?: 'add' | 'remove';
      wagerTarget?: 'total' | 'bonus' | 'rain';
    };

    const actionMode: 'add' | 'remove' = mode === 'remove' ? 'remove' : 'add';
    const targetScope: 'total' | 'bonus' | 'rain' =
      wagerTarget === 'bonus' ? 'bonus' : wagerTarget === 'rain' ? 'rain' : 'total';

    const parsedAmt = Number(amountUsd);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0 || parsedAmt > 10_000_000) {
      res.status(400).json({ error: 'Wager amount must be between $0.01 and $10,000,000 USD.' });
      return;
    }
    const cleanAmt = Number(parsedAmt.toFixed(4));
    const cleanOdd =
      typeof odd === 'number' && Number.isFinite(odd) && odd >= 1.01 && odd <= 1000
        ? Number(odd.toFixed(2))
        : 1.5;
    const cleanReason = (
      reason ||
      (actionMode === 'remove' ? 'Admin wager deduction' : 'Admin wager credit')
    )
      .trim()
      .slice(0, 140);
    const now = Date.now();
    const updatedRaces: WagerRaceRecord[] = [];
    let adjustedAmountUsd = cleanAmt;

    if (targetScope === 'bonus') {
      if (actionMode === 'add') {
        addWalletWagerRequirement(target, 'bonus', cleanAmt);
      } else {
        const before = Math.max(0, Number(target.bonusWagerRemainingUsd || 0));
        adjustedAmountUsd = Number(Math.min(before, cleanAmt).toFixed(4));
        const nextRem = Math.max(0, Number((before - cleanAmt).toFixed(4)));
        target.bonusWagerRemainingUsd = nextRem < 0.0001 ? 0 : nextRem;
        if (target.bonusWagerRemainingUsd === 0) {
          target.bonusWagerTargetUsd = 0;
        }
      }
    } else if (targetScope === 'rain') {
      if (actionMode === 'add') {
        addWalletWagerRequirement(target, 'rain', cleanAmt);
      } else {
        const before = Math.max(0, Number(target.rainWagerRemainingUsd || 0));
        adjustedAmountUsd = Number(Math.min(before, cleanAmt).toFixed(4));
        const nextRem = Math.max(0, Number((before - cleanAmt).toFixed(4)));
        target.rainWagerRemainingUsd = nextRem < 0.0001 ? 0 : nextRem;
        if (target.rainWagerRemainingUsd === 0) {
          target.rainWagerTargetUsd = 0;
        }
      }
    } else {
      // Qualified total wager (wagerCompletedUsd, wagerLedger, active milestones, live wager races)
      if (actionMode === 'add') {
        target.wagerCompletedUsd = Number(((target.wagerCompletedUsd || 0) + cleanAmt).toFixed(4));
        if (!Array.isArray(target.wagerLedger)) target.wagerLedger = [];
        target.wagerLedger.push({ amountUsd: cleanAmt, odd: cleanOdd, at: now });
        target.wagerLedger = compactWagerLedgerIfLarge(target.wagerLedger, now);
        applyWagerProgression(target, cleanAmt, cleanOdd, now);
      } else {
        const beforeTotal = Math.max(0, Number(target.wagerCompletedUsd || 0));
        adjustedAmountUsd = Number(Math.min(beforeTotal, cleanAmt).toFixed(4));
        const nextTotal = Math.max(0, Number((beforeTotal - cleanAmt).toFixed(4)));
        target.wagerCompletedUsd = nextTotal < 0.0001 ? 0 : nextTotal;

        // Deduct from recent wagerLedger entries backwards so Wager Rain eligibility reflects removal
        if (Array.isArray(target.wagerLedger) && target.wagerLedger.length > 0) {
          let toTrim = cleanAmt;
          for (let i = target.wagerLedger.length - 1; i >= 0 && toTrim > 1e-6; i--) {
            const entry = target.wagerLedger[i];
            if (!entry || entry.amountUsd <= 0) continue;
            if (entry.amountUsd <= toTrim + 1e-6) {
              toTrim -= entry.amountUsd;
              entry.amountUsd = 0;
            } else {
              entry.amountUsd = Number((entry.amountUsd - toTrim).toFixed(4));
              toTrim = 0;
            }
          }
          target.wagerLedger = target.wagerLedger.filter((e) => e && e.amountUsd > 0.0001);
        }

        // Deduct from any active personal wager milestones
        if (Array.isArray(target.wagerMilestones)) {
          for (const ms of target.wagerMilestones) {
            if (!ms || ms.status !== 'ACTIVE') continue;
            ms.progressWagerUsd = Math.max(
              0,
              Number(((ms.progressWagerUsd || 0) - cleanAmt).toFixed(4))
            );
          }
        }

        // Deduct from any LIVE Wager Races
        if (Array.isArray(store.wagerRaces)) {
          for (const race of store.wagerRaces) {
            if (!race || race.status !== 'LIVE' || !race.entries?.[target.id]) continue;
            const prevEntry = race.entries[target.id];
            const nextRaceWager = Math.max(
              0,
              Number(((prevEntry.wagerUsd || 0) - cleanAmt).toFixed(4))
            );
            if (nextRaceWager <= 0.0001) {
              delete race.entries[target.id];
            } else {
              prevEntry.wagerUsd = nextRaceWager;
              prevEntry.updatedAt = now;
            }
            updatedRaces.push(race);
          }
        }
      }
    }

    const scopeLabel =
      targetScope === 'bonus' ? 'BONUS_REQ' : targetScope === 'rain' ? 'RAIN_REQ' : 'TOTAL_WAGER';
    await appendAdminLog({
      adminEmail: admin.email,
      action: `${actionMode === 'remove' ? 'REMOVE' : 'ADD'}_${scopeLabel}_$${cleanAmt.toFixed(2)}`,
      targetUserId: target.id,
      targetUsername: target.username,
      reason:
        targetScope === 'total' && actionMode === 'add'
          ? `${cleanReason} (@ ${cleanOdd.toFixed(2)}x odd)`
          : cleanReason,
    });
    saveNow();
    await upsertUserDb(target);
    for (const race of updatedRaces) {
      await upsertWagerRaceDb(race);
    }
    if (updatedRaces.length > 0) {
      broadcastWagerRaces();
    }
    notifyUserWalletUpdated(target.id);

    res.json({
      ok: true,
      mode: actionMode,
      wagerTarget: targetScope,
      adjustedAmountUsd,
      creditedWagerUsd: actionMode === 'add' ? adjustedAmountUsd : 0,
      removedWagerUsd: actionMode === 'remove' ? adjustedAmountUsd : 0,
      totalWagerCompletedUsd: Number((target.wagerCompletedUsd || 0).toFixed(4)),
      wagerCompletedUsd: Number((target.wagerCompletedUsd || 0).toFixed(4)),
      rainWagerRemainingUsd: Number((target.rainWagerRemainingUsd || 0).toFixed(4)),
      bonusWagerRemainingUsd: Number((target.bonusWagerRemainingUsd || 0).toFixed(4)),
      wagerMilestones: target.wagerMilestones || [],
    });
  };

  router.post('/admin/users/:userId/wager', requireAdmin, handleAdminAdjustUserWager);
  router.post('/admin/users/:userId/add-wager', requireAdmin, handleAdminAdjustUserWager);

  // Admin: Assign individual Wager Milestone Bonus to a user
  router.post(
    '/admin/users/:userId/milestones',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const { userId } = req.params;
      const target = store.users[userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const {
        title,
        targetWagerUsd,
        minOdd,
        rewardUsdt,
        walletType,
        wagerMultiplier,
      } = (req.body || {}) as {
        title?: string;
        targetWagerUsd?: number;
        minOdd?: number;
        rewardUsdt?: number;
        walletType?: 'main' | 'bonus';
        wagerMultiplier?: number;
      };

      const cleanTitle = (title || '').trim().slice(0, 80) || 'VIP Wager Milestone';
      const parsedTarget = Number(targetWagerUsd);
      const parsedMinOdd = minOdd == null ? 1.2 : Number(minOdd);
      const parsedReward = Number(rewardUsdt);
      const cleanWallet: 'main' | 'bonus' = walletType === 'bonus' ? 'bonus' : 'main';
      const parsedMult =
        cleanWallet === 'bonus'
          ? Math.max(0, Math.min(100, Number(wagerMultiplier ?? 1) || 0))
          : 0;

      if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > 10_000_000) {
        res.status(400).json({ error: 'Target wager must be between $1 and $10,000,000 USD.' });
        return;
      }
      if (!Number.isFinite(parsedMinOdd) || parsedMinOdd < 1.01 || parsedMinOdd > 100) {
        res.status(400).json({ error: 'Minimum qualifying odd must be between 1.01x and 100x.' });
        return;
      }
      if (!Number.isFinite(parsedReward) || parsedReward < 0.05 || parsedReward > 100_000) {
        res.status(400).json({ error: 'Milestone reward must be between $0.05 and $100,000 USDT.' });
        return;
      }

      if (!Array.isArray(target.wagerMilestones)) target.wagerMilestones = [];
      if (target.wagerMilestones.length >= 40) {
        target.wagerMilestones = target.wagerMilestones.slice(0, 39);
      }

      const milestone: UserWagerMilestone = {
        id: `MS-${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
        title: cleanTitle,
        targetWagerUsd: Number(parsedTarget.toFixed(2)),
        progressWagerUsd: 0,
        minOdd: Number(parsedMinOdd.toFixed(2)),
        rewardUsdt: roundCrypto('USDT', parsedReward),
        walletType: cleanWallet,
        wagerMultiplier: Number(parsedMult.toFixed(2)),
        status: 'ACTIVE',
        createdAt: Date.now(),
        createdBy: admin.email,
      };

      target.wagerMilestones.unshift(milestone);
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'CREATE_WAGER_MILESTONE',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: `${milestone.title}: Wager $${milestone.targetWagerUsd.toFixed(2)} @ ≥${milestone.minOdd}x -> +$${milestone.rewardUsdt.toFixed(2)} USDT (${milestone.walletType})`,
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      res.json({ milestone, wagerMilestones: target.wagerMilestones });
    }
  );

  // Admin: Cancel/delete an individual user Wager Milestone
  router.delete(
    '/admin/users/:userId/milestones/:milestoneId',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const { userId, milestoneId } = req.params;
      const target = store.users[userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (!Array.isArray(target.wagerMilestones)) target.wagerMilestones = [];
      const ms = target.wagerMilestones.find((m) => m.id === milestoneId);
      if (!ms) {
        res.status(404).json({ error: 'Milestone not found.' });
        return;
      }
      if (ms.status === 'ACTIVE') {
        ms.status = 'CANCELLED';
      } else {
        target.wagerMilestones = target.wagerMilestones.filter((m) => m.id !== milestoneId);
      }

      await appendAdminLog({
        adminEmail: admin.email,
        action: 'CANCEL_WAGER_MILESTONE',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: ms.title,
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      res.json({ ok: true, wagerMilestones: target.wagerMilestones });
    }
  );

  // Admin: Instantly grant a VIP badge to a user. The shown badge is max(earned by wager, granted).
  router.post(
    '/admin/users/:userId/vip-badge',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const target = store.users[req.params.userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const { tier, reason } = req.body as { tier?: unknown; reason?: unknown };
      if (!isVipTierId(tier)) {
        res.status(400).json({ error: 'Choose a valid VIP tier.' });
        return;
      }
      const tierDef = getVipTier(tier)!;
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 140) : '';

      target.vipBadgeOverride = tier;
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'GRANT_VIP_BADGE',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: `${tierDef.label} VIP badge granted${cleanReason ? `: ${cleanReason}` : ''}`,
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      const vip = resolveVipStatus(target.wagerCompletedUsd, target.vipBadgeOverride);
      res.json({
        ok: true,
        vipBadgeOverride: target.vipBadgeOverride,
        displayedTier: vip.tier?.id ?? null,
      });
    }
  );

  // Admin: Remove a granted VIP badge. The player keeps any tier they earned through wagering.
  router.delete(
    '/admin/users/:userId/vip-badge',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const target = store.users[req.params.userId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const previous = getVipTier(target.vipBadgeOverride);
      delete target.vipBadgeOverride;
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'REVOKE_VIP_BADGE',
        targetUserId: target.id,
        targetUsername: target.username,
        reason: previous ? `${previous.label} VIP badge grant removed` : 'VIP badge grant cleared',
      });
      saveNow();
      await upsertUserDb(target);
      notifyUserWalletUpdated(target.id);

      const vip = resolveVipStatus(target.wagerCompletedUsd, target.vipBadgeOverride);
      res.json({ ok: true, vipBadgeOverride: null, displayedTier: vip.tier?.id ?? null });
    }
  );

  // Admin: Futures overview (markets, limits, open positions, per-user wallets).
  router.get('/admin/futures', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await getFuturesAdminOverview());
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load futures overview.' });
    }
  });

  // Admin: force-close a player's open futures position at the live price.
  router.post('/admin/futures/:id/close', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    try {
      const rec = await adminCloseFuturesPosition(String(req.params.id));
      const target = store.users[rec.userId];
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'FORCE_CLOSE_FUTURES',
        targetUserId: rec.userId,
        targetUsername: target?.username ?? 'unknown',
        reason: `${rec.side.toUpperCase()} ${rec.pairLabel} ${rec.leverage}x closed by admin · PnL ${(rec.realizedPnl ?? 0).toFixed(2)}`,
      });
      res.json({ ok: true, position: rec });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to close position.';
      res.status(message === 'Position not found.' ? 404 : 400).json({ error: message });
    }
  });

  router.get('/wallet/deposit-address', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const limitBlock = depositLimitBlock(user);
    if (limitBlock) {
      res.status(403).json({ error: limitBlock });
      return;
    }
    const wanted = String((req.query as { chain?: string }).chain || '').toUpperCase();
    const wantedCoin = String((req.query as { coin?: string }).coin || '').toUpperCase();
    const autoCoinsNow = () => [...bep20AutoCoins(), ...activeAutoCoins()];
    if (wanted === 'SOL' || wanted === 'TRC20') {
      const addr = await ensureChainAddress(user.id, wanted).catch((err) => {
        console.error('[HD chains] address failed:', err instanceof Error ? err.message : err);
        return null;
      });
      res.json({ network: wanted, address: addr || '', autoCredit: Boolean(addr), autoCoins: autoCoinsNow() });
      return;
    }
    const hd = isHdWalletActive() ? await ensureUserHdAddress(user).catch(() => null) : null;
    // Native BNB is only looked for on addresses whose owner picked BNB (it needs block reads).
    if (hd && wanted === 'BEP20' && wantedCoin === 'BNB') {
      await watchBnbDeposits(user).catch((err) => console.error('[HD] BNB watch failed:', err instanceof Error ? err.message : err));
    }
    res.json({
      network: 'BEP20',
      symbol: 'USDT',
      address: hd || user.depositAddresses.BEP20,
      autoCredit: Boolean(hd),
      // Coins (besides USDT on BEP20) that go to a personal address right now.
      autoCoins: autoCoinsNow(),
    });
  });

  // ---- Admin AI assistant (admin only; bonuses/notifications always need an explicit Confirm) ----
  router.get('/admin/ai/status', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ configured: isAdminAiConfigured(), bonusLimitUsd: getAdminAiBonusCap() });
  });

  router.post('/admin/ai/chat', requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!isAdminAiConfigured()) {
      res.status(503).json({
        error: 'The AI is not set up yet. Add ANTHROPIC_API_KEY or GEMINI_API_KEY in Render > Environment, then redeploy.',
      });
      return;
    }
    const email = req.authUser!.email;
    const limited = checkAdminAiRate(email);
    if (limited) {
      res.status(429).json({ error: limited });
      return;
    }
    try {
      res.json(await chatWithAdminAi(email, (req.body as { messages?: unknown })?.messages));
    } catch (e) {
      res.status(502).json({ error: e instanceof Error ? e.message : 'The AI request failed.' });
    }
  });

  router.post('/admin/ai/confirm', requireAdmin, async (req: AuthedRequest, res: Response) => {
    try {
      const message = await confirmAdminAiAction(req.authUser!.email, String((req.body as { id?: unknown })?.id ?? ''));
      res.json({ ok: true, message });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Could not complete that action.' });
    }
  });

  router.post('/admin/ai/cancel', requireAdmin, (req: AuthedRequest, res: Response) => {
    cancelAdminAiAction(req.authUser!.email, String((req.body as { id?: unknown })?.id ?? ''));
    res.json({ ok: true });
  });

  router.get('/admin/hd-wallet/status', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ ...getHdStatus(), chains: getChainsStatus() });
  });

  router.post('/admin/hd-chains/scan', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const chainsResult = await runChainsScan({ all: true });
    const bnbResult = await runBnbScan({ all: true });
    const result = { checked: chainsResult.checked + bnbResult.checked, credited: chainsResult.credited + bnbResult.credited };
    res.json({ ok: true, result, status: getChainsStatus(), bnb: getHdStatus().bnb });
  });

  router.post('/admin/hd-chains/sweep', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const moved = await runChainsSweep();
    res.json({ ok: true, moved, status: getChainsStatus() });
  });

  router.post('/admin/hd-wallet/scan', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const raw = Number((req.body as { fromBlock?: number })?.fromBlock);
    const result = await runHdScan(Number.isFinite(raw) && raw > 0 ? raw : undefined);
    res.json({ ok: Boolean(result), result, status: getHdStatus() });
  });

  router.post('/admin/hd-wallet/sweep', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const swept = await runHdSweep();
    res.json({ ok: true, swept, status: getHdStatus() });
  });

  router.post(
    '/admin/deposits/scan-onchain',
    requireAdmin,
    async (_req: AuthedRequest, res: Response) => {
      const summary = await scanAllPendingDepositsOnchain();
      res.json({ ok: true, ...summary });
    }
  );

  /**
   * Memory keeps only the newest 2,500 transactions; an older request that is still pending lives only in the
   * database. Load it back, keeping a single copy even if two calls load it at once (no double refund).
   */
  async function findWalletRequest(txId: string): Promise<TransactionRecord | undefined> {
    const inMemory = store.transactions.find((t) => t.id === txId);
    if (inMemory) return inMemory;
    try {
      const rows = await getWalletRequestsDb({ limit: 1000, pendingOnly: true });
      const already = store.transactions.find((t) => t.id === txId);
      if (already) return already;
      const found = rows?.find((r) => r.id === txId);
      if (found) {
        store.transactions.push(found);
        store.transactions.sort((a, b) => b.createdAt - a.createdAt);
      }
      return found;
    } catch (err) {
      console.error('[wallet] could not load the request from the database:', (err as Error)?.message);
      return undefined;
    }
  }

  // Player: take a withdrawal back while the admin has not started paying it.
  router.post('/wallet/withdraw/:txId/cancel', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const tx = await findWalletRequest(req.params.txId);
    // Nothing may be awaited between this check and the status change below.
    const problem = cancelError(tx, user.id, user.suspended);
    if (problem || !tx) {
      res.status(problem?.status ?? 404).json({ error: problem?.error ?? 'Withdrawal request not found.' });
      return;
    }
    const amount = Math.abs(tx.amount);
    const netLabel = tx.network ? ` (${tx.network})` : '';
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
    tx.status = 'rejected';
    tx.reviewedAt = Date.now();
    tx.reviewedBy = 'player';
    tx.details = `USDT${netLabel} withdrawal cancelled by you & refunded (${amount} USDT)`;
    saveNow();
    await upsertUserDb(user);
    await upsertTransactionDb(tx);
    notifyUserWalletUpdated(user.id);
    notifyAdminWalletQueueChanged();
    pushToAdmin('approvals', 'Withdrawal cancelled', `${user.username} cancelled ${amount.toFixed(2)} USDT`, { screen: 'requests' });
    res.json({ user: sanitizeUserForClient(user), transaction: tx, transactions: await getUserTransactionsForClient(user.id) });
  });

  router.post(
    '/admin/transactions/:txId/decision',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const { txId } = req.params;
      const tx = await findWalletRequest(txId);
      if (!tx || (tx.type !== 'deposit' && tx.type !== 'withdrawal')) {
        res.status(404).json({ error: 'Deposit or withdrawal transaction not found.' });
        return;
      }
      if (tx.status && tx.status !== 'pending') {
        res.status(400).json({ error: `Transaction has already been ${tx.status}.` });
        return;
      }

      const target = store.users[tx.userId];
      if (!target) {
        res.status(404).json({ error: 'Owner user account not found.' });
        return;
      }

      const { decision, note, txHash } = req.body as {
        decision?: 'processing' | 'approve' | 'reject' | 'reject_no_refund';
        note?: string;
        txHash?: string;
      };
      if (decision !== 'processing' && decision !== 'approve' && decision !== 'reject' && decision !== 'reject_no_refund') {
        res.status(400).json({ error: 'Decision must be processing, approve, reject or reject_no_refund.' });
        return;
      }
      const notAllowed = decisionError(tx, decision);
      if (notAllowed) {
        res.status(400).json({ error: notAllowed });
        return;
      }

      if (decision === 'processing') {
        const amount = Math.abs(tx.amount);
        tx.processingAt = Date.now();
        tx.details = `USDT${tx.network ? ` (${tx.network})` : ''} withdrawal processing: ${amount} USDT`;
        await appendAdminLog({
          adminEmail: admin.email,
          action: 'PROCESSING_WITHDRAWAL',
          targetUserId: target.id,
          targetUsername: target.username,
          reason: `${amount} USDT`,
        });
        saveNow();
        await upsertTransactionDb(tx);
        notifyUserWalletUpdated(target.id);
        notifyAdminWalletQueueChanged();
        notifyUserTransactionEvent(target.id, {
          id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
          txId: tx.id,
          type: 'withdrawal',
          status: 'pending',
          amount,
          network: tx.network,
          address: tx.address,
          message: `Your withdrawal of ${amount.toFixed(2)} USDT is being processed.`,
          createdAt: Date.now(),
        });
        res.json({ transaction: tx });
        return;
      }

      const cleanNote = (note || '').trim().slice(0, 140);
      const cleanTxHash = (txHash || '').trim().slice(0, 120);
      const absAmount = Math.abs(tx.amount);
      const netLabel = tx.network ? ` (${tx.network})` : '';

      if (tx.type === 'deposit' && decision === 'approve') {
        const approved = approveDepositTransaction(tx, {
          reviewedBy: admin.email,
          txHash: cleanTxHash || undefined,
          adminNote: cleanNote || undefined,
          isAutoOnchain: false,
        });
        if (!approved) {
          res.status(400).json({
            error: 'This on-chain transaction hash has already been used to approve a deposit.',
          });
          return;
        }
        res.json({ transaction: tx });
        return;
      }

      if (tx.type === 'deposit') {
        tx.status = 'rejected';
        tx.reviewedAt = Date.now();
        tx.reviewedBy = admin.email;
        if (cleanNote) tx.adminNote = cleanNote;
        tx.details = `USDT${netLabel} deposit rejected (${absAmount} USDT)${cleanNote ? `: ${cleanNote}` : ''}`;
      } else {
        if (decision === 'approve') {
          tx.status = 'approved';
          tx.reviewedAt = Date.now();
          tx.reviewedBy = admin.email;
          if (cleanTxHash) tx.txHash = cleanTxHash;
          if (cleanNote) tx.adminNote = cleanNote;
          tx.details = `USDT${netLabel} withdrawal paid (5–20 mins · No KYC): ${absAmount} USDT to ${tx.address ? `${tx.address.slice(0, 10)}...${tx.address.slice(-6)}` : 'address'}${cleanTxHash ? ` · TX ${cleanTxHash.slice(0, 12)}` : ''}`;
        } else {
          const refund = decision === 'reject';
          if (refund) target.balances.USDT = roundCrypto('USDT', (target.balances.USDT || 0) + absAmount);
          tx.status = 'rejected';
          tx.reviewedAt = Date.now();
          tx.reviewedBy = admin.email;
          if (cleanNote) tx.adminNote = cleanNote;
          tx.details = `USDT${netLabel} withdrawal rejected ${refund ? '& refunded' : '(no refund)'} (${absAmount} USDT)${cleanNote ? `: ${cleanNote}` : ''}`;
        }
      }

      await appendAdminLog({
        adminEmail: admin.email,
        action: `${decision.toUpperCase()}_${tx.type.toUpperCase()}`,
        targetUserId: target.id,
        targetUsername: target.username,
        reason: `${absAmount} USDT${netLabel}${cleanNote ? ` — ${cleanNote}` : ''}`,
      });

      saveNow();
      await upsertUserDb(target);
      await upsertTransactionDb(tx);
      notifyUserWalletUpdated(target.id);
      notifyAdminWalletQueueChanged();
      notifyUserTransactionEvent(target.id, {
        id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
        txId: tx.id,
        type: tx.type,
        status: tx.status!,
        amount: absAmount,
        network: tx.network,
        address: tx.address,
        txHash: tx.txHash,
        adminNote: tx.adminNote,
        message:
          tx.type === 'deposit'
            ? `Deposit request (${absAmount.toFixed(2)} USDT) was rejected${cleanNote ? `: ${cleanNote}` : '.'}`
            : decision === 'approve'
            ? `Withdrawal approved! ${absAmount.toFixed(2)} USDT (${tx.network || 'USDT'}) sent${cleanTxHash ? ` (TX ${cleanTxHash.slice(0, 12)}...)` : '.'}`
            : decision === 'reject_no_refund'
            ? `Withdrawal rejected${cleanNote ? `: ${cleanNote}` : '.'}`
            : `Withdrawal rejected & refunded: +${absAmount.toFixed(2)} USDT returned to Main Balance${cleanNote ? ` (${cleanNote})` : '.'}`,
        createdAt: Date.now(),
      });

      if (tx.type === 'deposit' && decision !== 'approve') {
        void sendDepositRejectedEmail(target, tx);
      } else if (tx.type === 'withdrawal' && decision === 'approve') {
        void sendWithdrawApprovedEmail(target, tx);
      } else if (tx.type === 'withdrawal' && decision === 'reject') {
        void sendWithdrawRejectedEmail(target, tx);
      }

      res.json({ transaction: tx });
    }
  );

  router.post('/admin/config', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const {
      rewardPercent,
      minBalanceUsd,
      maxClaimUsd,
      dropIntervalMinutes,
      claimWindowMinutes,
      autoRainEnabled,
      wagerRainEnabled,
      wagerRainPotUsd,
      wagerRainMinWagerUsd,
      wagerRainMinOdd,
      wagerRainLookbackDays,
      wagerRainIntervalMinutes,
      wagerRainJoinWindowMinutes,
      wagerRainMinDepositUsd,
      wagerRainDepositWithinDays,
      wagerRainNextDropAt,
      applyFrom,
      botBalanceRainMinCount,
      botBalanceRainMaxCount,
      botBalanceRainShareMinUsd,
      botBalanceRainShareMaxUsd,
      botWagerRainMinCount,
      botWagerRainMaxCount,
      botWagerRainShareMinUsd,
      botWagerRainShareMaxUsd,
    } = req.body as {
      botBalanceRainMinCount?: number;
      botBalanceRainMaxCount?: number;
      botBalanceRainShareMinUsd?: number;
      botBalanceRainShareMaxUsd?: number;
      botWagerRainMinCount?: number;
      botWagerRainMaxCount?: number;
      botWagerRainShareMinUsd?: number;
      botWagerRainShareMaxUsd?: number;
      rewardPercent?: number;
      minBalanceUsd?: number;
      maxClaimUsd?: number;
      dropIntervalMinutes?: number;
      claimWindowMinutes?: number;
      autoRainEnabled?: boolean;
      wagerRainEnabled?: boolean;
      wagerRainPotUsd?: number;
      wagerRainMinWagerUsd?: number;
      wagerRainMinOdd?: number;
      wagerRainLookbackDays?: number;
      wagerRainIntervalMinutes?: number;
      wagerRainJoinWindowMinutes?: number;
      wagerRainMinDepositUsd?: number;
      wagerRainDepositWithinDays?: number;
      wagerRainNextDropAt?: number | null;
      applyFrom?: 'now' | 'next';
    };

    if (typeof rewardPercent === 'number' && rewardPercent > 0 && rewardPercent <= 25) {
      store.rainConfig.rewardPercent = Number(rewardPercent);
    }
    if (typeof minBalanceUsd === 'number' && minBalanceUsd >= 0.01 && minBalanceUsd <= 100000) {
      store.rainConfig.minBalanceUsd = Number(minBalanceUsd);
    }
    if (typeof maxClaimUsd === 'number' && maxClaimUsd >= 0.01 && maxClaimUsd <= 10000) {
      store.rainConfig.maxClaimUsd = Number(maxClaimUsd);
    }
    if (typeof dropIntervalMinutes === 'number' && dropIntervalMinutes >= 1 && dropIntervalMinutes <= 1440) {
      store.rainConfig.dropIntervalMinutes = Math.round(dropIntervalMinutes);
    }
    if (typeof claimWindowMinutes === 'number' && claimWindowMinutes >= 1 && claimWindowMinutes <= 120) {
      store.rainConfig.claimWindowMinutes = Math.min(
        Math.round(claimWindowMinutes),
        store.rainConfig.dropIntervalMinutes
      );
    }
    store.rainConfig.payoutCurrency = 'USDT';
    store.rainConfig.rates = { USDT: 1 };
    if (typeof autoRainEnabled === 'boolean') {
      store.rainConfig.autoRainEnabled = autoRainEnabled;
    }

    // Wager-based rain configuration
    if (typeof wagerRainEnabled === 'boolean') {
      store.rainConfig.wagerRainEnabled = wagerRainEnabled;
    }
    if (typeof wagerRainPotUsd === 'number' && Number.isFinite(wagerRainPotUsd) && wagerRainPotUsd >= 0.01 && wagerRainPotUsd <= 100000) {
      store.rainConfig.wagerRainPotUsd = Number(wagerRainPotUsd.toFixed(2));
    }
    if (typeof wagerRainMinWagerUsd === 'number' && Number.isFinite(wagerRainMinWagerUsd) && wagerRainMinWagerUsd >= 0 && wagerRainMinWagerUsd <= 10000000) {
      store.rainConfig.wagerRainMinWagerUsd = Number(wagerRainMinWagerUsd.toFixed(2));
    }
    if (typeof wagerRainMinOdd === 'number' && Number.isFinite(wagerRainMinOdd) && wagerRainMinOdd >= 1.01 && wagerRainMinOdd <= 100) {
      store.rainConfig.wagerRainMinOdd = Number(wagerRainMinOdd.toFixed(2));
    }
    if (typeof wagerRainLookbackDays === 'number' && Number.isFinite(wagerRainLookbackDays) && wagerRainLookbackDays >= 1 && wagerRainLookbackDays <= 90) {
      store.rainConfig.wagerRainLookbackDays = Math.round(wagerRainLookbackDays);
    }
    if (typeof wagerRainIntervalMinutes === 'number' && Number.isFinite(wagerRainIntervalMinutes) && wagerRainIntervalMinutes >= 1 && wagerRainIntervalMinutes <= 1440) {
      store.rainConfig.wagerRainIntervalMinutes = Math.round(wagerRainIntervalMinutes);
    }
    if (typeof wagerRainJoinWindowMinutes === 'number' && Number.isFinite(wagerRainJoinWindowMinutes) && wagerRainJoinWindowMinutes >= 1 && wagerRainJoinWindowMinutes <= 120) {
      store.rainConfig.wagerRainJoinWindowMinutes = Math.min(
        Math.round(wagerRainJoinWindowMinutes),
        store.rainConfig.wagerRainIntervalMinutes
      );
    }
    if (typeof wagerRainMinDepositUsd === 'number' && Number.isFinite(wagerRainMinDepositUsd) && wagerRainMinDepositUsd >= 0 && wagerRainMinDepositUsd <= 1_000_000) {
      store.rainConfig.wagerRainMinDepositUsd = Number(wagerRainMinDepositUsd.toFixed(2));
    }
    if (typeof wagerRainDepositWithinDays === 'number' && Number.isFinite(wagerRainDepositWithinDays) && wagerRainDepositWithinDays >= 0 && wagerRainDepositWithinDays <= 365) {
      store.rainConfig.wagerRainDepositWithinDays = Math.round(wagerRainDepositWithinDays);
    }
    if (wagerRainNextDropAt === null || wagerRainNextDropAt === 0) {
      store.rainConfig.wagerRainNextDropAt = 0;
    } else if (typeof wagerRainNextDropAt === 'number' && Number.isFinite(wagerRainNextDropAt)) {
      const maxAhead = Date.now() + 90 * 86_400_000;
      if (wagerRainNextDropAt < Date.now() + 60_000) {
        res.status(400).json({ error: 'Pick a drop time at least 1 minute in the future.' });
        return;
      }
      if (wagerRainNextDropAt > maxAhead) {
        res.status(400).json({ error: 'The drop time can be at most 90 days ahead.' });
        return;
      }
      store.rainConfig.wagerRainNextDropAt = Math.round(wagerRainNextDropAt);
    }
    {
      const rawBot = { botBalanceRainMinCount, botBalanceRainMaxCount, botBalanceRainShareMinUsd, botBalanceRainShareMaxUsd, botWagerRainMinCount, botWagerRainMaxCount, botWagerRainShareMinUsd, botWagerRainShareMaxUsd } as Record<string, unknown>;
      const cfg = store.rainConfig as unknown as Record<string, number | undefined>;
      for (const key of Object.keys(rawBot)) {
        const v = rawBot[key];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
        const isCount = key.endsWith('Count');
        cfg[key] = isCount ? Math.min(200, Math.round(v)) : Math.min(1000, Number(v.toFixed(2)));
      }
      // Keep each min <= max
      for (const prefix of ['botBalanceRain', 'botWagerRain']) {
        const minC = `${prefix}MinCount`, maxC = `${prefix}MaxCount`;
        if (cfg[minC] !== undefined && cfg[maxC] !== undefined && (cfg[maxC] as number) < (cfg[minC] as number)) cfg[maxC] = cfg[minC];
        const minS = `${prefix}ShareMinUsd`, maxS = `${prefix}ShareMaxUsd`;
        if (cfg[minS] !== undefined && cfg[maxS] !== undefined && (cfg[maxS] as number) < (cfg[minS] as number)) cfg[maxS] = cfg[minS];
      }
    }
    const bodyEdges = (req.body as { gameHouseEdges?: GameHouseEdges }).gameHouseEdges;
    if (bodyEdges && typeof bodyEdges === 'object') {
      store.rainConfig.gameHouseEdges = sanitizeGameHouseEdges(
        bodyEdges,
        store.rainConfig.gameHouseEdges
      );
    }

    // Apply updated cycle & join-window timing immediately to active Balance & Wager rounds
    const now = Date.now();
    if (store.currentRainRound && store.currentRainRound.status === 'LIVE') {
      const round = store.currentRainRound;
      const clampedJoinWin = Math.min(
        store.rainConfig.claimWindowMinutes,
        store.rainConfig.dropIntervalMinutes
      );
      round.joinWindowMinutes = clampedJoinWin;
      const targetEndsAt = round.startedAt + store.rainConfig.dropIntervalMinutes * 60_000;
      round.endsAt =
        targetEndsAt > now + 15_000
          ? targetEndsAt
          : now + clampedJoinWin * 60_000;
      round.rewardPercent = store.rainConfig.rewardPercent;
      round.minBalanceUsd = store.rainConfig.minBalanceUsd;
      round.maxClaimUsd = store.rainConfig.maxClaimUsd ?? 1;
      store.nextRainAt = round.endsAt;
      await upsertRainRoundDb(round);
    }

    const applyToLiveWager = applyFrom !== 'next';
    if (applyToLiveWager && store.currentWagerRainRound && store.currentWagerRainRound.status === 'LIVE') {
      const wRound = store.currentWagerRainRound;
      const clampedWagerJoin = Math.min(
        store.rainConfig.wagerRainJoinWindowMinutes,
        store.rainConfig.wagerRainIntervalMinutes
      );
      wRound.joinWindowMinutes = clampedWagerJoin;
      const targetWagerEnds = wRound.startedAt + store.rainConfig.wagerRainIntervalMinutes * 60_000;
      wRound.endsAt =
        targetWagerEnds > now + 15_000
          ? targetWagerEnds
          : now + clampedWagerJoin * 60_000;
      wRound.wagerPotUsd = store.rainConfig.wagerRainPotUsd;
      wRound.maxClaimUsd = store.rainConfig.wagerRainPotUsd;
      wRound.minWagerUsd = store.rainConfig.wagerRainMinWagerUsd;
      wRound.minOdd = store.rainConfig.wagerRainMinOdd;
      wRound.lookbackDays = store.rainConfig.wagerRainLookbackDays;
      store.rainConfig.wagerRainRoundRule = {
        roundId: wRound.roundId,
        minDepositUsd: store.rainConfig.wagerRainMinDepositUsd ?? 0,
        depositWithinDays: store.rainConfig.wagerRainDepositWithinDays ?? 0,
      };
      // A scheduled drop time moves the live round's payout to exactly that moment.
      const sched = Number(store.rainConfig.wagerRainNextDropAt) || 0;
      if (sched > now + 60_000) {
        wRound.endsAt = sched;
        store.rainConfig.wagerRainNextDropAt = 0;
      }
      store.nextWagerRainAt = wRound.endsAt;
      await upsertRainRoundDb(wRound);
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_RAIN_CONFIG',
      reason: `Balance: ${store.rainConfig.rewardPercent}% / ${store.rainConfig.dropIntervalMinutes}m | Wager: $${store.rainConfig.wagerRainPotUsd} pot / $${store.rainConfig.wagerRainMinWagerUsd} @ ${store.rainConfig.wagerRainMinOdd}x (${store.rainConfig.wagerRainLookbackDays}d) / ${store.rainConfig.wagerRainIntervalMinutes}m`,
    });

    saveNow();
    await persistPlatformStateNow();
    broadcastRainState();
    res.json({ rainConfig: store.rainConfig });
  });

  // Global Site Settings & CMS (persisted in PostgreSQL platform_state)
  router.post('/admin/site-settings', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const resetDefaults = Boolean((req.body as { resetDefaults?: boolean })?.resetDefaults);
    const nextSettings = resetDefaults
      ? { ...DEFAULT_SITE_SETTINGS }
      : sanitizeSiteSettings(req.body, store.rainConfig.siteSettings);

    store.rainConfig.siteSettings = nextSettings;

    await appendAdminLog({
      adminEmail: admin.email,
      action: resetDefaults ? 'RESET_SITE_SETTINGS' : 'UPDATE_SITE_SETTINGS',
      reason: resetDefaults
        ? 'Reset site CMS & control flags to defaults'
        : `Site "${nextSettings.siteName}" · Maint=${nextSettings.maintenanceMode} · Reg=${nextSettings.registrationsOpen} · Dep=${nextSettings.depositsEnabled} · Wd=${nextSettings.withdrawalsEnabled}`,
    });

    saveNow();
    markAdminSyncNeeded();
    await persistPlatformStateNow();
    broadcastRainState();
    res.json({ siteSettings: nextSettings, rainConfig: store.rainConfig });
  });

  // Maintenance poster status board (stored inside site settings; no DB schema change)
  router.post('/admin/maintenance/updates', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const text = String((req.body as { text?: string })?.text ?? '').trim().slice(0, 500);
    if (!text) {
      res.status(400).json({ error: 'Update text is required.' });
      return;
    }
    const current = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
    const updates = [
      { id: `mu_${crypto.randomUUID().slice(0, 10)}`, text, at: new Date().toISOString() },
      ...(current.maintenanceUpdates || []),
    ].slice(0, 20);
    store.rainConfig.siteSettings = { ...current, maintenanceUpdates: updates };
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'POST_MAINTENANCE_UPDATE',
      reason: text.slice(0, 120),
    });
    saveNow();
    markAdminSyncNeeded();
    await persistPlatformStateNow();
    broadcastRainState();
    res.status(201).json({ siteSettings: store.rainConfig.siteSettings });
  });

  router.delete('/admin/maintenance/updates/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const current = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
    const id = String(req.params.id || '');
    store.rainConfig.siteSettings = {
      ...current,
      maintenanceUpdates: (current.maintenanceUpdates || []).filter((u) => u.id !== id),
    };
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'DELETE_MAINTENANCE_UPDATE',
      reason: id,
    });
    saveNow();
    markAdminSyncNeeded();
    await persistPlatformStateNow();
    broadcastRainState();
    res.json({ siteSettings: store.rainConfig.siteSettings });
  });

  // Per-Game House Edge Control (0.1% - 25% per game)
  router.post('/admin/game-edges', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { gameHouseEdges, resetDefaults } = req.body as {
      gameHouseEdges?: GameHouseEdges;
      resetDefaults?: boolean;
    };

    const nextEdges = resetDefaults
      ? { ...DEFAULT_GAME_HOUSE_EDGES }
      : sanitizeGameHouseEdges(gameHouseEdges, store.rainConfig.gameHouseEdges);

    store.rainConfig.gameHouseEdges = nextEdges;

    const summary = Object.entries(nextEdges)
      .map(([g, e]) => `${g}:${e}%`)
      .join(', ');

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_GAME_HOUSE_EDGE',
      reason: resetDefaults ? 'Reset all game house edges to defaults' : `Updated house edges (${summary})`,
    });

    saveNow();
    markAdminSyncNeeded();
    await persistPlatformStateNow();
    broadcastRainState();
    res.json({ rainConfig: store.rainConfig, gameHouseEdges: nextEdges });
  });

  // Multi-Banner CRUD
  router.post('/admin/promo-banners', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { enabled, badge, title, subtitle, ctaText, ctaTarget, accentColor, notifyUsersByEmail } =
      req.body as {
        enabled?: boolean;
        badge?: string;
        title?: string;
        subtitle?: string;
        ctaText?: string;
        ctaTarget?: string;
        accentColor?: 'emerald' | 'amber' | 'aurora';
        notifyUsersByEmail?: boolean;
      };

    const cleanTitle = (title || '').trim().slice(0, 120);
    const cleanSubtitle = (subtitle || '').trim().slice(0, 220);
    const cleanBadge = (badge || '').trim().slice(0, 32) || 'DEPOSIT BONUS';
    const cleanCta = (ctaText || '').trim().slice(0, 40) || 'Deposit Now';

    if (!cleanTitle) {
      res.status(400).json({ error: 'Promotional banner title is required.' });
      return;
    }
    if (ctaTarget && !isPromoInternalTarget(ctaTarget) && !normalizePromoUrl(ctaTarget)) {
      res.status(400).json({ error: 'Button link must be a valid http(s) URL, e.g. https://example.com/offer.' });
      return;
    }
    if (store.promoBanners.length >= 12) {
      res.status(400).json({ error: 'Maximum of 12 promotional banners allowed. Delete one first.' });
      return;
    }

    const now = Date.now();
    const banner: PromoBannerConfig = {
      id: `bnr_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
      enabled: enabled !== false,
      badge: cleanBadge,
      title: cleanTitle,
      subtitle: cleanSubtitle,
      ctaText: cleanCta,
      ctaTarget: sanitizePromoTarget(ctaTarget),
      accentColor:
        accentColor === 'amber'
          ? 'amber'
          : accentColor === 'aurora'
            ? 'aurora'
            : 'emerald',
      createdAt: now,
      updatedAt: now,
    };

    store.promoBanners.unshift(banner);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_PROMO_BANNER',
      reason: cleanTitle,
    });

    saveNow();
    await upsertPromoBannerDb(banner);
    broadcastPromoBanners();

    const settings = getSiteSettings();
    if (banner.enabled) {
      if (notifyUsersByEmail === true) {
        const siteName = (settings.siteName || 'HourDrop').trim() || 'HourDrop';
        void sendPromotionEmailBroadcast({
          badge: banner.badge || 'PROMOTION',
          subject: `${siteName} Promo: ${banner.title}`,
          headline: banner.title,
          message: banner.subtitle || `New promotion now live on ${siteName}: ${banner.title}!`,
          ctaLabel: banner.ctaText || 'Claim Now',
          audience: 'all',
        });
      } else if (notifyUsersByEmail !== false && settings.emailAutoPromoOnBanner !== false) {
        void sendBannerPromoEmail(banner);
      }
    }

    res.json({ banner, promoBanners: store.promoBanners });
  });

  router.patch('/admin/promo-banners/:bannerId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { bannerId } = req.params;
    const banner = store.promoBanners.find((b) => b.id === bannerId);
    if (!banner) {
      res.status(404).json({ error: 'Promotional banner not found.' });
      return;
    }

    const { enabled, badge, title, subtitle, ctaText, ctaTarget, accentColor } = req.body as {
      enabled?: boolean;
      badge?: string;
      title?: string;
      subtitle?: string;
      ctaText?: string;
      ctaTarget?: string;
      accentColor?: 'emerald' | 'amber' | 'aurora';
    };

    if (ctaTarget && !isPromoInternalTarget(ctaTarget) && !normalizePromoUrl(ctaTarget)) {
      res.status(400).json({ error: 'Button link must be a valid http(s) URL, e.g. https://example.com/offer.' });
      return;
    }
    if (typeof enabled === 'boolean') banner.enabled = enabled;
    if (typeof badge === 'string' && badge.trim()) banner.badge = badge.trim().slice(0, 32);
    if (typeof title === 'string' && title.trim()) banner.title = title.trim().slice(0, 120);
    if (typeof subtitle === 'string') banner.subtitle = subtitle.trim().slice(0, 220);
    if (typeof ctaText === 'string' && ctaText.trim()) banner.ctaText = ctaText.trim().slice(0, 40);
    if (ctaTarget) banner.ctaTarget = sanitizePromoTarget(ctaTarget);
    if (accentColor === 'amber' || accentColor === 'emerald' || accentColor === 'aurora') {
      banner.accentColor = accentColor;
    }
    banner.updatedAt = Date.now();

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_PROMO_BANNER',
      reason: `${banner.title} (${banner.enabled ? 'Visible' : 'Hidden'})`,
    });

    saveNow();
    await upsertPromoBannerDb(banner);
    broadcastPromoBanners();
    res.json({ banner, promoBanners: store.promoBanners });
  });

  router.delete('/admin/promo-banners/:bannerId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { bannerId } = req.params;
    const idx = store.promoBanners.findIndex((b) => b.id === bannerId);
    if (idx === -1) {
      res.status(404).json({ error: 'Promotional banner not found.' });
      return;
    }
    const [removed] = store.promoBanners.splice(idx, 1);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'DELETE_PROMO_BANNER',
      reason: removed.title,
    });

    saveNow();
    await deletePromoBannerDb(bannerId);
    broadcastPromoBanners();
    res.json({ ok: true, promoBanners: store.promoBanners });
  });

  // =======================
  // ADMIN DEPOSIT CURRENCIES CRUD
  // =======================
  router.post('/admin/deposit-currencies', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { symbol, name, network, address, usdRate, minDepositUsd, enabled } = req.body as {
      symbol?: string;
      name?: string;
      network?: string;
      address?: string;
      usdRate?: number;
      minDepositUsd?: number;
      enabled?: boolean;
    };

    const cleanSymbol = (symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const cleanName = (name || '').trim().slice(0, 40) || cleanSymbol;
    const cleanNetwork = (network || '').trim().slice(0, 20);
    const cleanAddress = (address || '').trim().slice(0, 140);
    const parsedRate = Number(usdRate);
    const parsedMin = minDepositUsd == null ? 1 : Number(minDepositUsd);

    if (cleanSymbol.length < 2) {
      res.status(400).json({ error: 'Currency symbol must be 2–12 alphanumeric characters (e.g. BTC, ETH, SOL).' });
      return;
    }
    if (cleanNetwork.length < 2) {
      res.status(400).json({ error: 'Chain / network label must be 2–20 characters (e.g. Bitcoin, TRC20, SOL).' });
      return;
    }
    if (cleanAddress.length < 10 || cleanAddress.length > 140) {
      res.status(400).json({ error: 'Deposit address must be between 10 and 140 characters.' });
      return;
    }
    {
      const chain = normalizeChain(cleanNetwork);
      if ((chain === 'TRC20' || chain === 'SOL') && !isAddressForChain(chain, cleanAddress)) {
        res.status(400).json({ error: `That is not a valid ${CHAIN_LABELS[chain]} address.` });
        return;
      }
      if (chain && !coinAllowedOnChain(cleanSymbol, chain) && ['USDT', 'USDC', 'BNB', 'SOL', 'TRX'].includes(cleanSymbol)) {
        res.status(400).json({ error: `${cleanSymbol} is not a coin on ${CHAIN_LABELS[chain]}.` });
        return;
      }
    }
    if (!Number.isFinite(parsedRate) || parsedRate <= 0 || parsedRate > 10_000_000) {
      res.status(400).json({ error: 'USD conversion rate must be greater than $0.' });
      return;
    }
    if (!Number.isFinite(parsedMin) || parsedMin < 0.1 || parsedMin > 100_000) {
      res.status(400).json({ error: 'Minimum deposit USD must be between $0.10 and $100,000.' });
      return;
    }

    store.depositCurrencies = ensureDefaultDepositCurrencies(store.depositCurrencies);
    if (store.depositCurrencies.length >= 30) {
      res.status(400).json({ error: 'Maximum of 30 deposit currencies allowed.' });
      return;
    }
    const duplicate = store.depositCurrencies.some(
      (c) =>
        c.symbol.toUpperCase() === cleanSymbol &&
        c.network.toUpperCase() === cleanNetwork.toUpperCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: `${cleanSymbol} (${cleanNetwork}) already exists in deposit currencies.`,
      });
      return;
    }

    const now = Date.now();
    const item: DepositCurrencyConfig = {
      id: `depcur_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
      symbol: cleanSymbol,
      name: cleanName,
      network: cleanNetwork,
      address: cleanAddress,
      usdRate: Number(parsedRate.toFixed(6)),
      minDepositUsd: Number(parsedMin.toFixed(2)),
      enabled: enabled !== false,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };

    store.depositCurrencies.push(item);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_DEPOSIT_CURRENCY',
      reason: `${item.symbol} (${item.network}) @ $${item.usdRate} USD -> ${item.address.slice(0, 10)}...`,
    });

    saveNow();
    await upsertDepositCurrencyDb(item);
    broadcastDepositCurrencies();
    res.json({ currency: item, depositCurrencies: store.depositCurrencies });
  });

  router.patch('/admin/deposit-currencies/:currencyId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { currencyId } = req.params;
    store.depositCurrencies = ensureDefaultDepositCurrencies(store.depositCurrencies);
    const item = store.depositCurrencies.find((c) => c.id === currencyId);
    if (!item) {
      res.status(404).json({ error: 'Deposit currency not found.' });
      return;
    }

    const { symbol, name, network, address, usdRate, minDepositUsd, enabled } = req.body as {
      symbol?: string;
      name?: string;
      network?: string;
      address?: string;
      usdRate?: number;
      minDepositUsd?: number;
      enabled?: boolean;
    };

    const prevAddress = item.address;

    if (!item.isDefault) {
      if (typeof symbol === 'string' && symbol.trim()) {
        const cleanSym = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        if (cleanSym.length < 2) {
          res.status(400).json({ error: 'Currency symbol must be 2–12 alphanumeric characters.' });
          return;
        }
        item.symbol = cleanSym;
      }
      if (typeof network === 'string' && network.trim()) {
        const cleanNet = network.trim().slice(0, 20);
        if (cleanNet.length < 2) {
          res.status(400).json({ error: 'Chain / network must be 2–20 characters.' });
          return;
        }
        item.network = cleanNet;
      }
    }

    if (typeof name === 'string' && name.trim()) {
      item.name = name.trim().slice(0, 40);
    }
    if (typeof address === 'string' && address.trim()) {
      const cleanAddr = address.trim().slice(0, 140);
      if (cleanAddr.length < 10) {
        res.status(400).json({ error: 'Deposit address must be at least 10 characters.' });
        return;
      }
      const chain = normalizeChain(item.network);
      if ((chain === 'TRC20' || chain === 'SOL') && !isAddressForChain(chain, cleanAddr)) {
        res.status(400).json({ error: `That is not a valid ${CHAIN_LABELS[chain]} address.` });
        return;
      }
      item.address = cleanAddr;
    }
    if (typeof usdRate === 'number') {
      if (!Number.isFinite(usdRate) || usdRate <= 0 || usdRate > 10_000_000) {
        res.status(400).json({ error: 'USD conversion rate must be greater than $0.' });
        return;
      }
      item.usdRate = Number(usdRate.toFixed(6));
    }
    if (typeof minDepositUsd === 'number') {
      if (!Number.isFinite(minDepositUsd) || minDepositUsd < 0.1 || minDepositUsd > 100_000) {
        res.status(400).json({ error: 'Minimum deposit USD must be between $0.10 and $100,000.' });
        return;
      }
      item.minDepositUsd = Number(minDepositUsd.toFixed(2));
    }
    if (typeof enabled === 'boolean') {
      item.enabled = enabled;
    }
    item.updatedAt = Date.now();

    // Propagate updated default USDT chain address to users still on the previous global default
    const updatedUsers: UserRecord[] = [];
    if (
      (item.id === DEFAULT_USDT_ERC20_ID || item.id === DEFAULT_USDT_BEP20_ID) &&
      item.address !== prevAddress
    ) {
      const netKey: UsdtNetwork = item.id === DEFAULT_USDT_BEP20_ID ? 'BEP20' : 'ERC20';
      for (const u of Object.values(store.users)) {
        if (
          !u.depositAddresses[netKey] ||
          u.depositAddresses[netKey].toLowerCase() === prevAddress.toLowerCase()
        ) {
          u.depositAddresses[netKey] = item.address;
          updatedUsers.push(u);
        }
      }
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_DEPOSIT_CURRENCY',
      reason: `${item.symbol} (${item.network}) ${item.enabled ? 'Visible' : 'Hidden'} @ $${item.usdRate}`,
    });

    saveNow();
    await upsertDepositCurrencyDb(item);
    for (const u of updatedUsers) {
      await upsertUserDb(u);
    }
    broadcastDepositCurrencies();
    res.json({ currency: item, depositCurrencies: store.depositCurrencies });
  });

  router.delete('/admin/deposit-currencies/:currencyId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { currencyId } = req.params;
    store.depositCurrencies = ensureDefaultDepositCurrencies(store.depositCurrencies);
    const idx = store.depositCurrencies.findIndex((c) => c.id === currencyId);
    if (idx === -1) {
      res.status(404).json({ error: 'Deposit currency not found.' });
      return;
    }
    const target = store.depositCurrencies[idx];
    if (target.isDefault || currencyId === DEFAULT_USDT_ERC20_ID || currencyId === DEFAULT_USDT_BEP20_ID) {
      res.status(400).json({
        error: 'Default USDT ERC20 / BEP20 chains cannot be deleted (you can edit or disable them instead).',
      });
      return;
    }

    const [removed] = store.depositCurrencies.splice(idx, 1);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'DELETE_DEPOSIT_CURRENCY',
      reason: `${removed.symbol} (${removed.network})`,
    });

    saveNow();
    await deleteDepositCurrencyDb(currencyId);
    broadcastDepositCurrencies();
    res.json({ ok: true, depositCurrencies: store.depositCurrencies });
  });

  router.post('/admin/rain/trigger', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { windowMinutes, rainType } = (req.body || {}) as {
      windowMinutes?: number;
      rainType?: RainType;
    };
    const override =
      typeof windowMinutes === 'number' && windowMinutes >= 1 && windowMinutes <= 120
        ? windowMinutes
        : undefined;
    const isWager = rainType === 'wager';
    const round = isWager
      ? startWagerRainRound(true, override)
      : startRainRound(true, override);
    await appendAdminLog({
      adminEmail: admin.email,
      action: isWager ? 'TRIGGER_WAGER_RAIN_DROP' : 'TRIGGER_RAIN_DROP',
      reason: `Manual ${isWager ? 'Wager' : 'Balance'} round ${round.roundId}${override ? ` (${override}m window)` : ''}`,
    });
    saveNow();
    await persistPlatformStateNow();
    res.json({ round });
  });

  router.post('/admin/rain/close', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { rainType } = (req.body || {}) as { rainType?: RainType };
    const isWager = rainType === 'wager';
    const closed = isWager ? closeWagerRainRound(true) : closeRainRound(true);
    if (!closed) {
      res.status(400).json({ error: `No live ${isWager ? 'wager ' : ''}rain round is currently active to close.` });
      return;
    }
    await appendAdminLog({
      adminEmail: admin.email,
      action: isWager ? 'DROP_AND_CLOSE_WAGER_RAIN' : 'DROP_AND_CLOSE_RAIN',
      reason: `Settled ${closed.roundId} (${closed.claims.length} joiners paid $${closed.totalUsdDistributed.toFixed(4)} USD)`,
    });
    saveNow();
    await persistPlatformStateNow();
    res.json({ round: closed });
  });

  // =======================
  // ADMIN WAGER RACE MANAGEMENT
  // =======================
  router.post('/admin/wager-race/start', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const {
      title,
      prizePoolUsdt,
      prizeSplits,
      minOdd,
      durationMinutes,
      walletType,
      wagerMultiplier,
      notifyUsersByEmail,
    } = (req.body || {}) as {
      title?: string;
      prizePoolUsdt?: number;
      prizeSplits?: number[];
      minOdd?: number;
      durationMinutes?: number;
      walletType?: 'main' | 'bonus';
      wagerMultiplier?: number;
      notifyUsersByEmail?: boolean;
    };

    const parsedPool = Number(prizePoolUsdt);
    const parsedMinOdd = minOdd == null ? 1.2 : Number(minOdd);
    const parsedDur = Number(durationMinutes ?? 60);
    if (!Number.isFinite(parsedPool) || parsedPool < 1 || parsedPool > 1_000_000) {
      res.status(400).json({ error: 'Prize pool must be between $1 and $1,000,000 USDT.' });
      return;
    }
    if (!Number.isFinite(parsedMinOdd) || parsedMinOdd < 1.01 || parsedMinOdd > 100) {
      res.status(400).json({ error: 'Minimum qualifying odd must be between 1.01x and 100x.' });
      return;
    }
    if (!Number.isFinite(parsedDur) || parsedDur < 1 || parsedDur > 10080) {
      res.status(400).json({ error: 'Race duration must be between 1 and 10,080 minutes (7 days).' });
      return;
    }

    const race = startWagerRace({
      title: (title || '').trim() || 'HourDrop Wager Race',
      prizePoolUsdt: parsedPool,
      prizeSplits: Array.isArray(prizeSplits) && prizeSplits.length > 0 ? prizeSplits : [50, 30, 20],
      minOdd: parsedMinOdd,
      durationMinutes: parsedDur,
      walletType: walletType === 'bonus' ? 'bonus' : 'main',
      wagerMultiplier: walletType === 'bonus' ? Math.max(0, Number(wagerMultiplier ?? 1) || 0) : 0,
      createdBy: admin.email,
    });

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'START_WAGER_RACE',
      reason: `${race.title} ($${race.prizePoolUsdt.toFixed(2)} USDT · ≥${race.minOdd}x odd · ${parsedDur}m)`,
    });
    saveNow();
    await upsertWagerRaceDb(race);

    if (notifyUsersByEmail === true) {
      const siteName = (getSiteSettings().siteName || 'HourDrop').trim() || 'HourDrop';
      void sendPromotionEmailBroadcast({
        badge: 'WAGER RACE LIVE',
        subject: `${siteName}: ${race.title} ($${race.prizePoolUsdt.toFixed(2)} USDT Pool)`,
        headline: `${race.title} — $${race.prizePoolUsdt.toFixed(2)} USDT Prize Pool`,
        message: `A new Wager Race has just launched for ${parsedDur} minutes! Place bets at >= ${race.minOdd.toFixed(2)}x odds to climb the live leaderboard.`,
        ctaLabel: 'Join Wager Race',
        audience: 'all',
      });
    }

    res.json({ race, wagerRaces: getWagerRaceSummaries() });
  });

  router.post(
    '/admin/wager-race/:raceId/settle',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const race = settleWagerRace(req.params.raceId, false);
      if (!race) {
        res.status(404).json({ error: 'Live wager race not found or already settled.' });
        return;
      }
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'SETTLE_WAGER_RACE',
        reason: `${race.title} ($${race.totalDistributedUsdt.toFixed(2)} USDT paid to ${race.winners.length} winners)`,
      });
      saveNow();
      await upsertWagerRaceDb(race);
      res.json({ race, wagerRaces: getWagerRaceSummaries() });
    }
  );

  router.delete(
    '/admin/wager-race/:raceId',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const race = settleWagerRace(req.params.raceId, true);
      if (!race) {
        res.status(404).json({ error: 'Live wager race not found or already closed.' });
        return;
      }
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'CANCEL_WAGER_RACE',
        reason: race.title,
      });
      saveNow();
      await upsertWagerRaceDb(race);
      res.json({ race, wagerRaces: getWagerRaceSummaries() });
    }
  );

  // =======================
  // ADMIN CASH CODES CRUD & SHARE
  // =======================
  router.post('/admin/cash-codes', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const {
      code,
      amountUsdt,
      maxUses,
      wagerMultiplier,
      minDepositUsd,
      minWagerUsd,
      minWagerWindowHours,
      maxTransferUsd,
      note,
      expiresInHours,
      enabled,
      notifyUsersByEmail,
    } = req.body as {
      minWagerUsd?: number;
      minWagerWindowHours?: number;
      maxTransferUsd?: number;
      minDepositUsd?: number;
      code?: string;
      amountUsdt?: number;
      maxUses?: number;
      wagerMultiplier?: number;
      note?: string;
      expiresInHours?: number | null;
      enabled?: boolean;
      notifyUsersByEmail?: boolean;
    };

    const generated = `HD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const cleanCode = (code || '').trim()
      ? (code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24)
      : generated;
    if (cleanCode.length < 3 || cleanCode.length > 24) {
      res.status(400).json({ error: 'Cash code must be 3–24 characters (A-Z, 0-9, _ or -).' });
      return;
    }

    const parsedAmt = Number(amountUsdt);
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0.01 || parsedAmt > 100000) {
      res.status(400).json({ error: 'Reward amount must be between $0.01 and $100,000 USDT.' });
      return;
    }

    const parsedMaxUses = maxUses == null ? 1 : Math.round(Number(maxUses));
    if (!Number.isFinite(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 10000) {
      res.status(400).json({ error: 'Max claims must be between 1 and 10,000.' });
      return;
    }

    const parsedWagerMult = wagerMultiplier == null ? 0 : Number(wagerMultiplier);
    if (!Number.isFinite(parsedWagerMult) || parsedWagerMult < 0 || parsedWagerMult > 100) {
      res.status(400).json({ error: 'Wager multiplier must be between 0x (no wager) and 100x.' });
      return;
    }

    const parsedMaxTransfer = maxTransferUsd == null || maxTransferUsd === ('' as unknown) ? 0 : Number(maxTransferUsd);
    if (!Number.isFinite(parsedMaxTransfer) || parsedMaxTransfer < 0 || parsedMaxTransfer > 10_000_000) {
      res.status(400).json({ error: 'Max transfer must be between $0 and $10,000,000.' });
      return;
    }
    if (parsedMaxTransfer > 0 && parsedWagerMult <= 0) {
      res.status(400).json({ error: 'Max transfer needs a wager: it limits moving money out of the Bonus Wallet.' });
      return;
    }

    const parsedMinDeposit = minDepositUsd == null || minDepositUsd === ('' as unknown) ? 0 : Number(minDepositUsd);
    if (!Number.isFinite(parsedMinDeposit) || parsedMinDeposit < 0 || parsedMinDeposit > 1_000_000) {
      res.status(400).json({ error: 'Deposit requirement must be between $0 and $1,000,000.' });
      return;
    }

    const parsedMinWager = minWagerUsd == null || minWagerUsd === ('' as unknown) ? 0 : Number(minWagerUsd);
    if (!Number.isFinite(parsedMinWager) || parsedMinWager < 0 || parsedMinWager > 10_000_000) {
      res.status(400).json({ error: 'Wager requirement must be between $0 and $10,000,000.' });
      return;
    }
    const parsedWindow = minWagerWindowHours == null || minWagerWindowHours === ('' as unknown) ? 24 : Math.round(Number(minWagerWindowHours));
    if (!Number.isFinite(parsedWindow) || parsedWindow < 1 || parsedWindow > 168) {
      res.status(400).json({ error: 'Wager window must be between 1 and 168 hours.' });
      return;
    }

    if (!Array.isArray(store.cashCodes)) store.cashCodes = [];
    if (store.cashCodes.filter((c) => !c.createdByUserId).length >= 100) {
      res.status(400).json({ error: 'Maximum of 100 cash codes allowed. Delete old codes first.' });
      return;
    }
    if (store.cashCodes.some((c) => c.code.toUpperCase() === cleanCode)) {
      res.status(409).json({ error: `Cash code "${cleanCode}" already exists.` });
      return;
    }

    const now = Date.now();
    const hours = expiresInHours == null ? null : Number(expiresInHours);
    const expiresAt =
      hours && Number.isFinite(hours) && hours > 0
        ? now + Math.min(24 * 365, hours) * 3600_000
        : null;

    const record: CashCodeRecord = {
      id: `cc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      code: cleanCode,
      amountUsdt: Number(parsedAmt.toFixed(2)),
      maxUses: parsedMaxUses,
      wagerMultiplier: Number(parsedWagerMult.toFixed(2)),
      minDepositUsd: Number(parsedMinDeposit.toFixed(2)),
      minWagerUsd: Number(parsedMinWager.toFixed(2)),
      minWagerWindowHours: parsedWindow,
      maxTransferUsd: Number(parsedMaxTransfer.toFixed(2)),
      note: (note || '').trim().slice(0, 140) || undefined,
      enabled: enabled !== false,
      expiresAt,
      claims: [],
      createdAt: now,
      updatedAt: now,
    };

    store.cashCodes.unshift(record);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_CASH_CODE',
      reason: `${record.code} ($${record.amountUsdt.toFixed(2)} USDT · ${record.wagerMultiplier > 0 ? `${record.wagerMultiplier}x wager` : 'No wager'} · max ${record.maxUses})`,
    });

    saveNow();
    await upsertCashCodeDb(record);

    if (notifyUsersByEmail === true && record.enabled) {
      const siteName = (getSiteSettings().siteName || 'HourDrop').trim() || 'HourDrop';
      const wagerNote =
        record.wagerMultiplier > 0
          ? `${record.wagerMultiplier}x wager in Bonus Wallet`
          : '0x wager — instant Main Wallet credit';
      void sendPromotionEmailBroadcast({
        badge: 'CASH CODE DROP',
        subject: `${siteName}: Claim $${record.amountUsdt.toFixed(2)} USDT Cash Code (${record.code})`,
        headline: `New $${record.amountUsdt.toFixed(2)} USDT Cash Code Dropped`,
        message: `Use promo code ${record.code} inside your Wallet or Hourly Rain page to claim $${record.amountUsdt.toFixed(2)} USDT (${wagerNote}). Limited to ${record.maxUses} claim${record.maxUses === 1 ? '' : 's'}!${record.note ? `\n\n${record.note}` : ''}`,
        promoCode: record.code,
        ctaLabel: 'Redeem Cash Code',
        audience: 'all',
      });
    }

    res.json({ cashCode: record, cashCodes: store.cashCodes });
  });

  router.patch('/admin/cash-codes/:codeId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { codeId } = req.params;
    if (!Array.isArray(store.cashCodes)) store.cashCodes = [];
    const target = store.cashCodes.find((c) => c.id === codeId);
    if (!target) {
      res.status(404).json({ error: 'Cash code not found.' });
      return;
    }

    const { enabled, maxUses, amountUsdt, wagerMultiplier, note, minDepositUsd, minWagerUsd, minWagerWindowHours, maxTransferUsd } = req.body as {
      maxTransferUsd?: number;
      minWagerUsd?: number;
      minWagerWindowHours?: number;
      minDepositUsd?: number;
      enabled?: boolean;
      maxUses?: number;
      amountUsdt?: number;
      wagerMultiplier?: number;
      note?: string;
    };

    if (typeof enabled === 'boolean') target.enabled = enabled;
    if (typeof maxUses === 'number' && Number.isFinite(maxUses) && maxUses >= 1 && maxUses <= 10000) {
      target.maxUses = Math.round(maxUses);
    }
    if (typeof amountUsdt === 'number' && Number.isFinite(amountUsdt) && amountUsdt >= 0.01 && amountUsdt <= 100000) {
      target.amountUsdt = Number(amountUsdt.toFixed(2));
    }
    if (typeof wagerMultiplier === 'number' && Number.isFinite(wagerMultiplier) && wagerMultiplier >= 0 && wagerMultiplier <= 100) {
      target.wagerMultiplier = Number(wagerMultiplier.toFixed(2));
    }
    if (typeof minDepositUsd === 'number' && Number.isFinite(minDepositUsd) && minDepositUsd >= 0 && minDepositUsd <= 1_000_000) {
      target.minDepositUsd = Number(minDepositUsd.toFixed(2));
    }
    if (typeof minWagerUsd === 'number' && Number.isFinite(minWagerUsd) && minWagerUsd >= 0 && minWagerUsd <= 10_000_000) {
      target.minWagerUsd = Number(minWagerUsd.toFixed(2));
    }
    if (typeof minWagerWindowHours === 'number' && Number.isFinite(minWagerWindowHours) && minWagerWindowHours >= 1 && minWagerWindowHours <= 168) {
      target.minWagerWindowHours = Math.round(minWagerWindowHours);
    }
    if (typeof note === 'string') {
      target.note = note.trim().slice(0, 140) || undefined;
    }
    if (typeof maxTransferUsd === 'number' && Number.isFinite(maxTransferUsd) && maxTransferUsd >= 0 && maxTransferUsd <= 10_000_000) {
      target.maxTransferUsd = Number(maxTransferUsd.toFixed(2));
    }
    if (!(target.wagerMultiplier > 0)) target.maxTransferUsd = 0;
    target.updatedAt = Date.now();

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_CASH_CODE',
      reason: `${target.code} (${target.enabled ? 'Active' : 'Paused'} · $${target.amountUsdt.toFixed(2)} · ${target.wagerMultiplier}x)`,
    });

    saveNow();
    await upsertCashCodeDb(target);
    res.json({ cashCode: target, cashCodes: store.cashCodes });
  });

  router.post('/admin/cash-codes/:codeId/share', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { codeId } = req.params;
    if (!Array.isArray(store.cashCodes)) store.cashCodes = [];
    const target = store.cashCodes.find((c) => c.id === codeId);
    if (!target) {
      res.status(404).json({ error: 'Cash code not found.' });
      return;
    }
    if (!target.enabled) {
      res.status(400).json({ error: 'Enable the cash code before sharing it in chat.' });
      return;
    }
    const remaining = Math.max(0, target.maxUses - target.claims.length);
    const wagerTag =
      target.wagerMultiplier > 0
        ? `${target.wagerMultiplier}x wager on Bonus Wallet`
        : '0x wager (instant Main Wallet)';

    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      userId: admin.id,
      username: 'ADMIN',
      isAdmin: true,
      type: 'user' as const,
      text: `CASH CODE DROP: "${target.code}" — Claim $${target.amountUsdt.toFixed(2)} USDT (${wagerTag} · ${remaining}/${target.maxUses} claims left). Redeem inside Wallet or Rain page!${target.note ? ` [${target.note}]` : ''}`,
      meta: {
        cashCode: target.code,
        amountUsdt: target.amountUsdt,
        wagerMultiplier: target.wagerMultiplier,
        remaining,
        maxUses: target.maxUses,
        note: target.note,
      },
      createdAt: Date.now(),
    };
    broadcastChatMessage(msg);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'SHARE_CASH_CODE',
      reason: `Shared ${target.code} in public chat`,
    });
    saveNow();
    res.json({ ok: true, message: msg });
  });

  router.delete('/admin/cash-codes/:codeId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { codeId } = req.params;
    if (!Array.isArray(store.cashCodes)) store.cashCodes = [];
    const idx = store.cashCodes.findIndex((c) => c.id === codeId);
    if (idx === -1) {
      res.status(404).json({ error: 'Cash code not found.' });
      return;
    }
    if (store.cashCodes[idx].createdByUserId && !store.cashCodes[idx].refundedAt) {
      await refundUserCashCode(store.cashCodes[idx], 'removed by Admin');
    }
    const [removed] = store.cashCodes.splice(idx, 1);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'DELETE_CASH_CODE',
      reason: removed.code,
    });

    saveNow();
    await deleteCashCodeDb(codeId);
    res.json({ ok: true, cashCodes: store.cashCodes });
  });

  // =======================
  // ADMIN BOT USERS (Random chat + custom rain amount)
  // =======================
  router.post('/admin/bots', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { username, rainAmountUsd, chatEnabled, rainEnabled, customPhrases } = req.body as {
      username?: string;
      rainAmountUsd?: number;
      chatEnabled?: boolean;
      rainEnabled?: boolean;
      customPhrases?: string[];
    };

    const cleanUsername = (username || '').trim();
    const botNameErr = validateUsernameChoice(cleanUsername);
    if (botNameErr) {
      res.status(botNameErr.includes('taken') ? 409 : 400).json({ error: botNameErr });
      return;
    }
    const amt = Number(rainAmountUsd);
    if (!Number.isFinite(amt) || amt < 0 || amt > 1000) {
      res.status(400).json({ error: 'Bot rain amount must be between $0.00 and $1,000.00 USD.' });
      return;
    }

    const cleanPhrases = Array.isArray(customPhrases)
      ? customPhrases.map((p) => String(p).trim()).filter((p) => p.length > 0).slice(0, 20)
      : undefined;

    const bot: BotUserRecord = {
      id: `bot_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      username: cleanUsername,
      avatarUrl: pickRandomBotAvatar(),
      rainAmountUsd: Number(amt.toFixed(4)),
      chatEnabled: chatEnabled !== false,
      rainEnabled: rainEnabled !== false,
      customPhrases: cleanPhrases && cleanPhrases.length > 0 ? cleanPhrases : undefined,
      createdAt: Date.now(),
    };

    store.bots[bot.id] = bot;
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_BOT_USER',
      targetUsername: bot.username,
      reason: `Rain $${bot.rainAmountUsd.toFixed(2)} USD · chat=${bot.chatEnabled} · rain=${bot.rainEnabled}`,
    });
    saveNow();
    await upsertBotDb(bot);
    broadcastOnlineCount();

    res.json({ bot });
  });

  router.patch('/admin/bots/:botId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { botId } = req.params;
    const bot = store.bots[botId];
    if (!bot) {
      res.status(404).json({ error: 'Bot user not found.' });
      return;
    }

    const { rainAmountUsd, chatEnabled, rainEnabled, customPhrases } = req.body as {
      rainAmountUsd?: number;
      chatEnabled?: boolean;
      rainEnabled?: boolean;
      customPhrases?: string[];
    };

    if (typeof rainAmountUsd === 'number') {
      if (!Number.isFinite(rainAmountUsd) || rainAmountUsd < 0 || rainAmountUsd > 1000) {
        res.status(400).json({ error: 'Bot rain amount must be between $0.00 and $1,000.00 USD.' });
        return;
      }
      bot.rainAmountUsd = Number(rainAmountUsd.toFixed(4));
    }
    if (typeof chatEnabled === 'boolean') {
      bot.chatEnabled = chatEnabled;
    }
    if (typeof rainEnabled === 'boolean') {
      bot.rainEnabled = rainEnabled;
    }
    if (Array.isArray(customPhrases)) {
      const cleanPhrases = customPhrases
        .map((p) => String(p).trim())
        .filter((p) => p.length > 0)
        .slice(0, 20);
      bot.customPhrases = cleanPhrases.length > 0 ? cleanPhrases : undefined;
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'UPDATE_BOT_USER',
      targetUsername: bot.username,
      reason: `Rain $${bot.rainAmountUsd.toFixed(2)} USD · chat=${bot.chatEnabled} · rain=${bot.rainEnabled}`,
    });
    saveNow();
    await upsertBotDb(bot);
    broadcastOnlineCount();

    res.json({ bot });
  });

  router.post('/admin/bots/:botId/chat', requireAdmin, (req: AuthedRequest, res: Response) => {
    const { botId } = req.params;
    const bot = store.bots[botId];
    if (!bot) {
      res.status(404).json({ error: 'Bot user not found.' });
      return;
    }
    const { text } = req.body as { text?: string };
    const message = postBotChatMessage(bot, text);
    res.json({ message });
  });

  router.post('/admin/bots/:botId/rain', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { botId } = req.params;
      const bot = store.bots[botId];
      if (!bot) {
        res.status(404).json({ error: 'Bot user not found.' });
        return;
      }
      const participant = joinRainForBot(bot);
      res.json({ participant });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join rain for bot.' });
    }
  });

  router.delete('/admin/bots/:botId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { botId } = req.params;
    const bot = store.bots[botId];
    if (!bot) {
      res.status(404).json({ error: 'Bot user not found.' });
      return;
    }
    delete store.bots[botId];
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'DELETE_BOT_USER',
      targetUsername: bot.username,
      reason: 'Removed bot user',
    });
    saveNow();
    await deleteBotDb(botId);
    broadcastOnlineCount();
    res.json({ ok: true });
  });

  // =======================
  // ADMIN CHAT MODERATION (PIN / REMOVE / CLEAR), ADMIN TIPPING & SUPPORT INBOX
  // =======================
  router.post('/admin/chat/clear', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const clearedCount = store.chatMessages.length;
    store.chatMessages = [];
    store.pinnedChatMessageId = null;

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CLEAR_PUBLIC_CHAT',
      reason: `Cleared ${clearedCount} public chat messages`,
    });
    saveNow();
    await clearChatMessagesDb();
    await persistPlatformStateNow();

    broadcastChatCleared();
    broadcastChatPin(null);
    res.json({ ok: true, clearedCount });
  });

  router.post('/admin/chat/:messageId/pin', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { messageId } = req.params;
    const { unpin } = (req.body || {}) as { unpin?: boolean };
    const msg = store.chatMessages.find((m) => m.id === messageId);
    if (!msg && !unpin) {
      res.status(404).json({ error: 'Chat message not found.' });
      return;
    }

    const shouldUnpin = Boolean(unpin) || store.pinnedChatMessageId === messageId;
    store.pinnedChatMessageId = shouldUnpin ? null : messageId;

    await appendAdminLog({
      adminEmail: admin.email,
      action: shouldUnpin ? 'UNPIN_CHAT_MESSAGE' : 'PIN_CHAT_MESSAGE',
      targetUsername: msg?.username,
      reason: msg ? msg.text.slice(0, 90) : 'Cleared pinned message',
    });
    saveNow();
    await persistPlatformStateNow();

    const pinnedChatMessage = getPinnedChatMessage();
    broadcastChatPin(pinnedChatMessage);
    res.json({ pinnedChatMessage });
  });

  router.delete('/admin/chat/:messageId', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { messageId } = req.params;
    const idx = store.chatMessages.findIndex((m) => m.id === messageId);
    if (idx === -1) {
      res.status(404).json({ error: 'Chat message not found.' });
      return;
    }
    const [removed] = store.chatMessages.splice(idx, 1);
    if (store.pinnedChatMessageId === messageId) {
      store.pinnedChatMessageId = null;
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'REMOVE_CHAT_MESSAGE',
      targetUserId: removed.userId,
      targetUsername: removed.username,
      reason: removed.text.slice(0, 100),
    });
    saveNow();
    await deleteChatMessageDb(messageId);
    await persistPlatformStateNow();

    const pinnedChatMessage = getPinnedChatMessage();
    broadcastChatRemoved(messageId, pinnedChatMessage);
    res.json({ ok: true, pinnedChatMessage });
  });

  router.post('/admin/tip', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { userId, username, amountUsdt, note } = req.body as {
      userId?: string;
      username?: string;
      amountUsdt?: number;
      note?: string;
    };

    let target = userId ? store.users[userId] : undefined;
    if (!target && username) {
      const cleanName = username.trim().replace(/^@/, '').toLowerCase();
      const foundId = store.usernameIndex[cleanName];
      if (foundId) target = store.users[foundId];
    }
    if (!target) {
      res.status(400).json({
        error: 'Only registered player accounts can receive USDT tips.',
      });
      return;
    }

    const amt = Number(amountUsdt);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 100_000) {
      res.status(400).json({ error: 'Tip amount must be between $0.01 and $100,000 USDT.' });
      return;
    }

    const cleanAmt = roundCrypto('USDT', amt);
    if (cleanAmt <= 0) {
      res.status(400).json({ error: 'Tip amount is too small.' });
      return;
    }
    const cleanNote = (note || '').trim().slice(0, 120);

    target.balances.USDT = roundCrypto('USDT', (target.balances.USDT || 0) + cleanAmt);
    const tx = recordTransaction(
      target.id,
      'tip',
      'USDT',
      cleanAmt,
      `Admin Tip: +${cleanAmt.toFixed(2)} USDT to Main Balance${cleanNote ? ` · ${cleanNote}` : ''}`,
      { status: 'approved', walletType: 'main', adminNote: cleanNote || undefined }
    );

    await appendAdminLog({
      adminEmail: admin.email,
      action: `TIP_${cleanAmt.toFixed(2)}_USDT`,
      targetUserId: target.id,
      targetUsername: target.username,
      reason: cleanNote || 'Admin player tip',
    });
    saveNow();
    await upsertUserDb(target);
    await upsertTransactionDb(tx);

    notifyUserWalletUpdated(target.id);
    notifyUserTransactionEvent(target.id, {
      id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
      txId: tx.id,
      type: 'tip',
      status: 'approved',
      amount: cleanAmt,
      adminNote: cleanNote || undefined,
      message: `ADMIN tipped you +${cleanAmt.toFixed(2)} USDT! Credited to your Main Balance.${cleanNote ? ` (${cleanNote})` : ''}`,
      createdAt: Date.now(),
    });

    broadcastChatMessage({
      id: `msg-${crypto.randomUUID()}`,
      userId: 'system',
      username: 'ADMIN',
      isAdmin: true,
      type: 'system',
      text: `ADMIN tipped @${target.username} ${cleanAmt.toFixed(2)} USDT!${cleanNote ? ` — ${cleanNote}` : ''}`,
      meta: {
        tipAmountUsdt: cleanAmt,
        recipientUserId: target.id,
        recipientUsername: target.username,
      },
      createdAt: Date.now(),
    });

    res.json({
      ok: true,
      transaction: tx,
      targetUser: {
        id: target.id,
        username: target.username,
        balanceUsdt: target.balances.USDT,
      },
    });
  });

  router.get('/admin/users/:userId/details', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const { userId } = req.params;
    const u = store.users[userId];
    if (!u) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const transactions = store.transactions
      .filter((t) => t.userId === u.id)
      .slice(0, 150)
      .map((t) => ({ ...t, status: t.status || 'approved' }));

    // store.bets holds only the newest 200 bets of the whole site, so a player's own bets come from
    // Postgres; otherwise the admin sees "no bets" for a player who has thousands.
    const memBets = store.bets.filter((b) => b.userId === u.id);
    const dbBets = isDbLoaded() ? await getUserBetsDb(u.id, 60).catch(() => null) : null;
    const seenBetIds = new Set<string>();
    const recentBets = [...memBets, ...(dbBets ?? [])]
      .filter((b) => (seenBetIds.has(b.id) ? false : (seenBetIds.add(b.id), true)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60);
    const supportMessages = (store.supportMessages || [])
      .filter((m) => m.userId === u.id)
      .sort((a, b) => a.createdAt - b.createdAt);

    const totalWithdrawnUsd = store.transactions
      .filter((t) => t.userId === u.id && t.type === 'withdrawal' && t.status === 'approved')
      .reduce((sum, t) => sum + Math.abs(t.usdValue || t.amount || 0), 0);
    const totalBetProfitUsd = recentBets.reduce((sum, b) => sum + (b.profitAmount || 0), 0);

    res.json({
      user: {
        id: u.id,
        username: u.username,
        avatarUrl: u.avatarUrl,
        email: u.email,
        authMethod: u.authMethod,
        firebaseUid: u.firebaseUid,
        isAdmin: u.isAdmin,
        suspended: u.suspended,
        suspensionReason: u.suspensionReason,
        balances: u.balances,
        rainBalanceUsdt: Math.max(0, roundCrypto('USDT', u.rainBalanceUsdt || 0)),
        bonusBalanceUsdt: Math.max(0, roundCrypto('USDT', u.bonusBalanceUsdt || 0)),
        depositAddresses: u.depositAddresses,
        totalBalanceUsd: getUsdValue(u.balances),
        totalDepositedUsd: u.totalDepositedUsd,
        totalWithdrawnUsd: Number(totalWithdrawnUsd.toFixed(4)),
        totalBetProfitUsd: Number(totalBetProfitUsd.toFixed(4)),
        hasDeposited: u.hasDeposited,
        rainWagerRemainingUsd: Number((u.rainWagerRemainingUsd || 0).toFixed(4)),
        rainWagerTargetUsd: Number((u.rainWagerTargetUsd || 0).toFixed(4)),
        bonusWagerRemainingUsd: Number((u.bonusWagerRemainingUsd || 0).toFixed(4)),
        bonusWagerTargetUsd: Number((u.bonusWagerTargetUsd || 0).toFixed(4)),
        wagerCompletedUsd: Number((u.wagerCompletedUsd || 0).toFixed(4)),
        rainBypassRequirements: Boolean(u.rainBypassRequirements),
        rainBypassUntil: u.rainBypassUntil,
        wagerMilestones: Array.isArray(u.wagerMilestones) ? u.wagerMilestones.slice(0, 40) : [],
        vipBadgeOverride: u.vipBadgeOverride,
        kyc: {
          status: u.kyc.status,
          fullName: u.kyc.fullName,
          country: u.kyc.country,
          dateOfBirth: u.kyc.dateOfBirth,
          documentType: u.kyc.documentType,
          documentNumberMasked: u.kyc.documentNumberMasked,
          submittedAt: u.kyc.submittedAt,
          verifiedAt: u.kyc.verifiedAt,
          rejectionReason: u.kyc.rejectionReason,
        },
        twoFactorEnabled: u.twoFactor.enabled,
        fairness: {
          clientSeed: u.fairness.clientSeed,
          nonce: u.fairness.nonce,
          serverSeedHash: u.fairness.serverSeedHash,
        },
        createdAt: u.createdAt,
        lastActiveAt: u.lastActiveAt,
      },
      transactions,
      recentBets,
      supportMessages,
    });
  });

  router.get('/admin/support/threads', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const grouped = new Map<string, SupportMessage[]>();
    for (const msg of store.supportMessages || []) {
      const list = grouped.get(msg.userId) || [];
      list.push(msg);
      grouped.set(msg.userId, list);
    }

    // Include all registered users so Admin can inspect and initiate a 1-on-1 personal chat with any player
    for (const u of Object.values(store.users)) {
      if (!grouped.has(u.id)) {
        grouped.set(u.id, []);
      }
    }

    const threads = Array.from(grouped.entries())
      .map(([uid, msgs]) => {
        const sorted = [...msgs].sort((a, b) => a.createdAt - b.createdAt);
        const owner = store.users[uid];
        const latest = sorted[sorted.length - 1] || null;
        const unreadCount = sorted.filter((m) => m.senderRole === 'user' && !m.readByAdmin).length;
        return {
          userId: uid,
          username: owner?.username || latest?.username || 'Player',
          email: owner?.email || '',
          avatarUrl: owner?.avatarUrl || latest?.avatarUrl,
          balanceUsdt: owner ? owner.balances.USDT : 0,
          suspended: owner ? owner.suspended : false,
          isAdmin: owner ? owner.isAdmin : false,
          unreadCount,
          lastMessage: latest,
          messages: sorted,
        };
      })
      .filter((t) => !t.isAdmin || t.messages.length > 0)
      .sort((a, b) => {
        if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
        const aTime = a.lastMessage?.createdAt || 0;
        const bTime = b.lastMessage?.createdAt || 0;
        if (bTime !== aTime) return bTime - aTime;
        return a.username.localeCompare(b.username);
      });

    res.json({ threads });
  });

  router.post('/admin/support/:userId/reply', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const { userId } = req.params;
    const target = store.users[userId];
    if (!target) {
      res.status(404).json({ error: 'Player account not found.' });
      return;
    }
    const { text, image, file } = req.body as { text?: string; image?: string; file?: unknown };
    const clean = (text || '').trim();
    const doc = file ? parseSupportFile(file) : null;
    if (file && !doc) {
      res.status(400).json({ error: 'File must be a PDF, TXT, CSV, DOC(X), XLS(X) or ZIP under 3 MB.' });
      return;
    }
    const pic = !doc && image ? parseSupportImage(image) : null;
    if (image && !doc && !pic) {
      res.status(400).json({ error: 'Picture must be a PNG, JPEG or WebP image under 1.5 MB.' });
      return;
    }
    if ((!clean && !pic && !doc) || clean.length > 500) {
      res.status(400).json({ error: 'Reply must be 1–500 characters, a picture or a file.' });
      return;
    }
    let mediaId: string | undefined;
    if (doc) {
      mediaId = `med_${crypto.randomUUID().slice(0, 16)}`;
      await insertSupportMediaDb({ id: mediaId, userId: target.id, mime: doc.mimeTag, dataB64: doc.base64, createdAtMs: Date.now() });
    } else if (pic) {
      mediaId = `med_${crypto.randomUUID().slice(0, 16)}`;
      await insertSupportMediaDb({ id: mediaId, userId: target.id, mime: pic.mimeType, dataB64: pic.base64, createdAtMs: Date.now() });
    }

    for (const m of store.supportMessages || []) {
      if (m.userId === target.id && m.senderRole === 'user' && !m.readByAdmin) {
        m.readByAdmin = true;
      }
    }

    const msg: SupportMessage = {
      id: `sup_${crypto.randomUUID().slice(0, 12)}`,
      userId: target.id,
      username: target.username,
      avatarUrl: target.avatarUrl,
      senderRole: 'admin',
      senderName: 'ADMIN Support',
      text: clean,
      mediaId,
      mediaMime: doc?.mimeTag ?? pic?.mimeType,
      readByAdmin: true,
      readByUser: false,
      createdAt: Date.now(),
    };
    store.supportMessages.push(msg);
    if (store.supportMessages.length > 1500) {
      store.supportMessages.splice(0, store.supportMessages.length - 1500);
    }
    saveNow();
    await markSupportReadByAdminDb(target.id);
    await upsertSupportMessageDb(msg);
    sendSupportMessageWs(target.id, msg);
    res.json({ message: msg });
    if (clean && botMentionedIn(clean)) {
      const adminUser = req.authUser!;
      handleBotCall(adminUser.email, clean, target.isAdmin ? { kind: 'own_thread', adminUserId: target.id } : { kind: 'player_thread', playerId: target.id });
    }
  });

  router.post('/admin/support/:userId/read', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const { userId } = req.params;
    let updated = false;
    for (const m of store.supportMessages || []) {
      if (m.userId === userId && m.senderRole === 'user' && !m.readByAdmin) {
        m.readByAdmin = true;
        updated = true;
      }
    }
    if (updated) {
      saveNow();
      await markSupportReadByAdminDb(userId);
    }
    res.json({ ok: true });
  });

  // =======================
  // ADMIN CHAT STUDIO (COIN DROP, TRIVIA, NOTICE POST)
  // =======================
  router.post('/admin/chat/coindrop', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const {
      title,
      potUsdt,
      maxParticipants,
      durationMinutes,
      minBalanceUsd,
      minWagerUsd,
      lookbackDays,
      minOdd,
      wagerMultiplier,
    } = req.body as {
      title?: string;
      potUsdt?: number;
      maxParticipants?: number;
      durationMinutes?: number;
      minBalanceUsd?: number;
      minWagerUsd?: number;
      lookbackDays?: number;
      minOdd?: number;
      wagerMultiplier?: number;
    };

    const parsedPot = Number(potUsdt);
    const parsedMax = Number(maxParticipants);
    const parsedDuration = Number(durationMinutes);
    if (!Number.isFinite(parsedPot) || parsedPot < 0.1 || parsedPot > 100000) {
      res.status(400).json({ error: 'Coin Drop pot must be between $0.10 and $100,000 USDT.' });
      return;
    }
    if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > 500) {
      res.status(400).json({ error: 'Max participants must be between 1 and 500.' });
      return;
    }
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 180) {
      res.status(400).json({ error: 'Duration must be between 1 and 180 minutes.' });
      return;
    }

    const drop = createCoinDrop({
      title,
      potUsdt: parsedPot,
      maxParticipants: parsedMax,
      durationMinutes: parsedDuration,
      minBalanceUsd: Math.max(0, Number(minBalanceUsd) || 0),
      minWagerUsd: Math.max(0, Number(minWagerUsd) || 0),
      lookbackDays: Math.max(1, Math.min(365, Math.round(Number(lookbackDays) || 7))),
      minOdd: Math.max(1.01, Number(minOdd) || 1.2),
      wagerMultiplier: Math.max(0, Number(wagerMultiplier) || 0),
      createdBy: admin.email,
    });

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_COIN_DROP',
      reason: `${drop.title} ($${drop.potUsdt.toFixed(2)} USDT · max ${drop.maxParticipants} · ${parsedDuration}m)`,
    });
    saveNow();
    await upsertCoinDropDb(drop);

    res.json({ drop });
  });

  router.post(
    '/admin/chat/coindrop/:dropId/settle',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const drop = settleCoinDrop(req.params.dropId);
      if (!drop) {
        res.status(404).json({ error: 'Live coin drop not found or already settled.' });
        return;
      }
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'SETTLE_COIN_DROP',
        reason: `Settled ${drop.id} (${drop.claims.length} joiners · $${drop.totalDistributedUsd.toFixed(2)} distributed)`,
      });
      saveNow();
      await upsertCoinDropDb(drop);
      res.json({ drop });
    }
  );

  router.get('/admin/multi-finder', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const q = String(req.query.user || '').trim().replace(/^@/, '').toLowerCase();
    try {
      if (!q) {
        res.json({ sweep: await sweepMultiAccounts(20) });
        return;
      }
      const user = Object.values(store.users).find(
        (u) => u.username.toLowerCase() === q || u.email.toLowerCase() === q || u.id.toLowerCase() === q
      );
      if (!user) {
        res.status(404).json({ error: 'No player with that username or email.' });
        return;
      }
      res.json({ report: await analyzeMultiAccount(user) });
    } catch (err) {
      console.error('[multi-finder] failed:', err);
      res.status(500).json({ error: 'The check failed. Try again.' });
    }
  });

  router.post('/admin/chat/games', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const v = validateChatGame(req.body || {}, 10_000);
    if (!v.ok) {
      res.status(400).json({ error: v.error });
      return;
    }
    try {
      const game = createChatGame(v.plan);
      await appendAdminLog({
        adminEmail: req.authUser!.email,
        action: 'CREATE_CHAT_GAME',
        reason: `${v.plan.game} $${v.plan.prizeUsd.toFixed(2)} (${game.id})`,
      });
      res.json({ game });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to post the game.' });
    }
  });

  router.post('/admin/chat/games/:gameId/cancel', requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!cancelChatGame(req.params.gameId)) {
      res.status(404).json({ error: 'That game is not running.' });
      return;
    }
    await appendAdminLog({ adminEmail: req.authUser!.email, action: 'CANCEL_CHAT_GAME', reason: req.params.gameId });
    res.json({ ok: true });
  });

  router.post('/admin/chat/trivia', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { question, answer, hint, rewardUsdt, maxWinners, wagerMultiplier, durationMinutes } =
      req.body as {
        question?: string;
        answer?: string;
        hint?: string;
        rewardUsdt?: number;
        maxWinners?: number;
        wagerMultiplier?: number;
        durationMinutes?: number;
      };

    const cleanQ = (question || '').trim();
    const cleanA = (answer || '').trim();
    const parsedReward = Number(rewardUsdt);
    const parsedWinners = Number(maxWinners ?? 1);
    const parsedDuration = Number(durationMinutes ?? 10);

    if (cleanQ.length < 3 || cleanQ.length > 220) {
      res.status(400).json({ error: 'Trivia question must be 3–220 characters.' });
      return;
    }
    if (cleanA.length < 1 || cleanA.length > 120) {
      res.status(400).json({ error: 'Trivia answer must be 1–120 characters.' });
      return;
    }
    if (!Number.isFinite(parsedReward) || parsedReward < 0.05 || parsedReward > 10000) {
      res.status(400).json({ error: 'Trivia reward must be between $0.05 and $10,000 USDT.' });
      return;
    }
    if (!Number.isFinite(parsedWinners) || parsedWinners < 1 || parsedWinners > 50) {
      res.status(400).json({ error: 'Max winners must be between 1 and 50.' });
      return;
    }

    const trivia = createTriviaDrop({
      question: cleanQ,
      answer: cleanA,
      hint,
      rewardUsdt: parsedReward,
      maxWinners: parsedWinners,
      wagerMultiplier: Math.max(0, Number(wagerMultiplier) || 0),
      durationMinutes: Number.isFinite(parsedDuration) ? parsedDuration : 10,
      createdBy: admin.email,
    });

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'CREATE_TRIVIA_DROP',
      reason: `$${trivia.rewardUsdt.toFixed(2)} x${trivia.maxWinners}: ${trivia.question.slice(0, 60)}`,
    });
    saveNow();
    await upsertTriviaDropDb(trivia);

    res.json({ trivia });
  });

  router.post(
    '/admin/chat/trivia/:triviaId/close',
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const trivia = closeTriviaDrop(req.params.triviaId, false);
      if (!trivia) {
        res.status(404).json({ error: 'Live trivia round not found or already closed.' });
        return;
      }
      await appendAdminLog({
        adminEmail: admin.email,
        action: 'CLOSE_TRIVIA_DROP',
        reason: `Closed ${trivia.id} (${trivia.winners.length} winners)`,
      });
      saveNow();
      await upsertTriviaDropDb(trivia);
      res.json({ trivia });
    }
  );

  router.post('/admin/chat/rainbot-say', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const text = String((req.body as { text?: unknown })?.text ?? '').replace(/[<>]/g, '').trim().slice(0, 280);
    if (!text) {
      res.status(400).json({ error: 'Enter a message for Rainbot to post.' });
      return;
    }
    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      userId: 'rainbot',
      username: getSiteSettings().rainbotName?.trim() || 'Rainbot',
      type: 'rainbot_live' as const,
      text,
      createdAt: Date.now(),
    };
    broadcastChatMessage(msg);
    await appendAdminLog({ adminEmail: admin.email, action: 'RAINBOT_SAY', reason: text.slice(0, 120) });
    saveNow();
    res.json({ message: msg });
  });

  router.post('/admin/chat/notice', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { title, body, category, pinToTop, ctaLabel, ctaTarget } = req.body as {
      title?: string;
      body?: string;
      category?: 'info' | 'promo' | 'maintenance' | 'alert';
      pinToTop?: boolean;
      ctaLabel?: string;
      ctaTarget?: 'wallet' | 'rain' | 'games';
    };

    const cleanTitle = (title || '').trim().slice(0, 100);
    const cleanBody = (body || '').trim().slice(0, 280);
    if (!cleanTitle || !cleanBody) {
      res.status(400).json({ error: 'Notice title and message body are required.' });
      return;
    }

    const cleanCat: 'info' | 'promo' | 'maintenance' | 'alert' =
      category === 'promo' || category === 'maintenance' || category === 'alert'
        ? category
        : 'info';
    const cleanCtaTarget: 'wallet' | 'rain' | 'games' | undefined =
      ctaTarget === 'wallet' || ctaTarget === 'rain' || ctaTarget === 'games'
        ? ctaTarget
        : undefined;
    const cleanCtaLabel = (ctaLabel || '').trim().slice(0, 36) || undefined;

    const now = Date.now();
    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      userId: admin.id,
      username: 'ADMIN Notice',
      avatarUrl: admin.avatarUrl,
      isAdmin: true,
      type: 'admin_notice' as const,
      text: `${cleanTitle} — ${cleanBody}`,
      meta: {
        title: cleanTitle,
        body: cleanBody,
        category: cleanCat,
        ctaLabel: cleanCtaLabel,
        ctaTarget: cleanCtaTarget,
      },
      createdAt: now,
    };

    broadcastChatMessage(msg);
    if (pinToTop) {
      store.pinnedChatMessageId = msg.id;
      broadcastChatPin(msg);
      await persistPlatformStateNow();
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'POST_CHAT_NOTICE',
      reason: `[${cleanCat.toUpperCase()}] ${cleanTitle}`,
    });
    saveNow();

    res.json({ message: msg, pinnedChatMessage: getPinnedChatMessage() });
  });

  // Restore & Merge Legacy Data from Firestore into Cloud SQL PostgreSQL
  router.post('/admin/import-firestore', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const body = (req.body || {}) as {
      mode?: 'merge_restore' | 'overwrite';
      adminUsers?: Record<string, unknown>[];
      players?: Record<string, unknown>[];
      adminTransactions?: Record<string, unknown>[];
      playerTransactions?: Record<string, unknown>[];
      supportMessages?: Record<string, unknown>[];
      recentBets?: Record<string, unknown>[];
      chatMessages?: Record<string, unknown>[];
      bots?: Record<string, unknown>[];
      promoBanners?: Record<string, unknown>[];
      depositCurrencies?: Record<string, unknown>[];
      cashCodes?: Record<string, unknown>[];
      platformConfig?: Record<string, unknown> | null;
      rainState?: Record<string, unknown> | null;
    };

    const mode: 'merge_restore' | 'overwrite' =
      body.mode === 'overwrite' ? 'overwrite' : 'merge_restore';

    const safeJsonParse = <T>(raw: unknown, fallback: T): T => {
      if (typeof raw !== 'string' || !raw.trim()) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };

    const safeNum = (v: unknown, def = 0): number => {
      const n = Number(v);
      return Number.isFinite(n) ? n : def;
    };

    const rawAdminUsers = Array.isArray(body.adminUsers) ? body.adminUsers : [];
    const rawPlayers = Array.isArray(body.players) ? body.players : [];

    // Combine /admin_users and /players keyed by emailLower (or doc id fallback)
    interface CombinedLegacyUser {
      idCandidates: string[];
      firebaseUid?: string;
      email: string;
      username: string;
      authMethod: 'local' | 'google';
      passwordHash?: string;
      browserRestoreHash?: string;
      avatarUrl?: string;
      isAdmin: boolean;
      suspended: boolean;
      suspensionReason?: string;
      balanceUsdt: number;
      rainBalanceUsdt: number;
      bonusBalanceUsdt: number;
      erc20Address?: string;
      bep20Address?: string;
      totalDepositedUsd: number;
      hasDeposited: boolean;
      rainWagerRemainingUsd: number;
      rainWagerTargetUsd: number;
      bonusWagerRemainingUsd: number;
      bonusWagerTargetUsd: number;
      wagerCompletedUsd: number;
      wagerLedger: WagerLedgerEntry[];
      wagerMilestones: UserWagerMilestone[];
      rainBypassRequirements: boolean;
      clientSeed?: string;
      nonce: number;
      kycStatus: KycStatus;
      twoFactorEnabled: boolean;
      theme: 'dark' | 'light';
      createdAtMs: number;
      updatedAtMs: number;
    }

    const importNow = Date.now();
    const combinedByEmail = new Map<string, CombinedLegacyUser>();

    const ingestRawUser = (raw: Record<string, unknown>, source: 'admin_users' | 'players') => {
      const emailRaw = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
      const docId = typeof raw._docId === 'string' ? raw._docId.trim() : '';
      const recId = typeof raw.id === 'string' ? raw.id.trim() : '';
      const uid =
        typeof raw.firebaseUid === 'string' && raw.firebaseUid.trim()
          ? raw.firebaseUid.trim()
          : typeof raw.uid === 'string' && raw.uid.trim()
            ? raw.uid.trim()
            : source === 'players' && docId
              ? docId
              : '';
      if (!emailRaw) return;

      const parsedLedger = Array.isArray(raw.wagerLedger)
        ? (raw.wagerLedger as WagerLedgerEntry[])
        : safeJsonParse<WagerLedgerEntry[]>(raw.wagerLedgerJson, []);
      const parsedMilestones = Array.isArray(raw.wagerMilestones)
        ? (raw.wagerMilestones as UserWagerMilestone[])
        : safeJsonParse<UserWagerMilestone[]>(raw.wagerMilestonesJson, []);

      const prev = combinedByEmail.get(emailRaw);
      const idCandidates = Array.from(
        new Set([...(prev?.idCandidates || []), recId, uid, docId].filter(Boolean))
      );

      const balMain = safeNum(raw.balanceUsdt, 0);
      const balRain = safeNum(raw.rainBalanceUsdt, 0);
      const balBonus = safeNum(raw.bonusBalanceUsdt, 0);
      const totalDep = safeNum(raw.totalDepositedUsd, 0);
      const wagerDone = safeNum(raw.wagerCompletedUsd, 0);
      const rawUpdated = safeNum(raw.updatedAtMs, safeNum(raw.updatedAt, 0));
      const rawCreated = safeNum(raw.createdAtMs, safeNum(raw.createdAt, Date.now()));

      const kycRaw = raw.kycStatus;
      const kycStatus: KycStatus =
        kycRaw === 'pending' || kycRaw === 'verified' || kycRaw === 'rejected'
          ? kycRaw
          : prev?.kycStatus || 'unverified';

      const next: CombinedLegacyUser = {
        idCandidates,
        firebaseUid: uid || prev?.firebaseUid,
        email: emailRaw,
        username:
          typeof raw.username === 'string' && raw.username.trim()
            ? raw.username.trim()
            : prev?.username || emailRaw.split('@')[0] || 'player',
        authMethod:
          raw.authMethod === 'google' || prev?.authMethod === 'google' ? 'google' : 'local',
        passwordHash:
          typeof raw.passwordHash === 'string' && raw.passwordHash
            ? raw.passwordHash
            : prev?.passwordHash,
        browserRestoreHash:
          typeof raw.browserRestoreHash === 'string' && raw.browserRestoreHash
            ? raw.browserRestoreHash
            : prev?.browserRestoreHash,
        avatarUrl:
          typeof raw.avatarUrl === 'string' && raw.avatarUrl
            ? raw.avatarUrl
            : prev?.avatarUrl,
        isAdmin: emailRaw === ADMIN_EMAIL,
        suspended:
          typeof raw.suspended === 'boolean' ? raw.suspended : prev?.suspended ?? false,
        suspensionReason:
          typeof raw.suspensionReason === 'string'
            ? raw.suspensionReason
            : prev?.suspensionReason,
        balanceUsdt: Math.max(prev?.balanceUsdt ?? 0, balMain),
        rainBalanceUsdt: Math.max(prev?.rainBalanceUsdt ?? 0, balRain),
        bonusBalanceUsdt: Math.max(prev?.bonusBalanceUsdt ?? 0, balBonus),
        erc20Address:
          typeof raw.erc20Address === 'string' && raw.erc20Address.length >= 10
            ? raw.erc20Address
            : prev?.erc20Address,
        bep20Address:
          typeof raw.bep20Address === 'string' && raw.bep20Address.length >= 10
            ? raw.bep20Address
            : prev?.bep20Address,
        totalDepositedUsd: Math.max(prev?.totalDepositedUsd ?? 0, totalDep),
        hasDeposited: Boolean(raw.hasDeposited || prev?.hasDeposited || totalDep > 0),
        rainWagerRemainingUsd:
          rawUpdated >= (prev?.updatedAtMs ?? 0)
            ? safeNum(raw.rainWagerRemainingUsd, prev?.rainWagerRemainingUsd ?? 0)
            : prev?.rainWagerRemainingUsd ?? 0,
        rainWagerTargetUsd: Math.max(
          prev?.rainWagerTargetUsd ?? 0,
          safeNum(raw.rainWagerTargetUsd, 0)
        ),
        bonusWagerRemainingUsd:
          rawUpdated >= (prev?.updatedAtMs ?? 0)
            ? safeNum(raw.bonusWagerRemainingUsd, prev?.bonusWagerRemainingUsd ?? 0)
            : prev?.bonusWagerRemainingUsd ?? 0,
        bonusWagerTargetUsd: Math.max(
          prev?.bonusWagerTargetUsd ?? 0,
          safeNum(raw.bonusWagerTargetUsd, 0)
        ),
        wagerCompletedUsd: Math.max(prev?.wagerCompletedUsd ?? 0, wagerDone),
        wagerLedger:
          // Compare amounts kept after the same retention rules, not entry counts: a compacted
          // ledger holds many bets per entry, and expired bets must not win the comparison.
          wagerLedgerTotalUsd(compactWagerLedger(parsedLedger, importNow)) >=
          wagerLedgerTotalUsd(compactWagerLedger(prev?.wagerLedger, importNow))
            ? compactWagerLedger(parsedLedger, importNow)
            : compactWagerLedger(prev?.wagerLedger, importNow),
        wagerMilestones:
          parsedMilestones.length >= (prev?.wagerMilestones?.length || 0)
            ? parsedMilestones.slice(0, 40)
            : prev?.wagerMilestones || [],
        rainBypassRequirements: Boolean(raw.rainBypassRequirements || prev?.rainBypassRequirements),
        clientSeed:
          typeof raw.clientSeed === 'string' && raw.clientSeed.trim()
            ? raw.clientSeed.trim()
            : prev?.clientSeed,
        nonce: Math.max(prev?.nonce ?? 0, Math.trunc(safeNum(raw.nonce, 0))),
        kycStatus,
        twoFactorEnabled: Boolean(raw.twoFactorEnabled || prev?.twoFactorEnabled),
        theme:
          raw.theme === 'light' || prev?.theme === 'light' ? 'light' : 'dark',
        createdAtMs: Math.min(prev?.createdAtMs ?? rawCreated, rawCreated),
        updatedAtMs: Math.max(prev?.updatedAtMs ?? 0, rawUpdated),
      };

      combinedByEmail.set(emailRaw, next);
    };

    for (const r of rawAdminUsers) ingestRawUser(r, 'admin_users');
    for (const r of rawPlayers) ingestRawUser(r, 'players');

    const idRemap = new Map<string, string>();
    let createdUsers = 0;
    let restoredUsers = 0;

    const ensureUniqueUsername = (desired: string, currentUserId?: string): string => {
      const clean = desired.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'player';
      const base = clean.length >= 3 ? clean : `${clean}123`.slice(0, 20);
      const owner = store.usernameIndex[base.toLowerCase()];
      if (!owner || owner === currentUserId) return base;
      for (let i = 1; i <= 50; i++) {
        const candidate = `${base.slice(0, 16)}_${i}`;
        const cOwner = store.usernameIndex[candidate.toLowerCase()];
        if (!cOwner || cOwner === currentUserId) return candidate;
      }
      return `usr_${crypto.randomBytes(3).toString('hex')}`;
    };

    const firebaseUidInUse = (uid: string, ignoreUserId?: string): boolean => {
      return Object.values(store.users).some(
        (u) => u.firebaseUid === uid && u.id !== ignoreUserId
      );
    };

    for (const leg of combinedByEmail.values()) {
      const existingByEmailId = store.emailIndex[leg.email];
      const existingByUid = leg.firebaseUid
        ? Object.values(store.users).find((u) => u.firebaseUid === leg.firebaseUid)?.id
        : undefined;
      const existingById = leg.idCandidates.find((cid) => Boolean(store.users[cid]));
      const existingId = existingByEmailId || existingByUid || existingById;
      const existing = existingId ? store.users[existingId] : undefined;

      if (existing) {
        for (const cid of leg.idCandidates) {
          idRemap.set(cid, existing.id);
        }
        idRemap.set(existing.id, existing.id);

        const isEmptyPgRow =
          (existing.totalDepositedUsd || 0) === 0 &&
          (existing.wagerCompletedUsd || 0) === 0 &&
          (existing.balances?.USDT || 0) === 0 &&
          (existing.rainBalanceUsdt || 0) === 0 &&
          (existing.bonusBalanceUsdt || 0) === 0;

        if (mode === 'overwrite' || isEmptyPgRow) {
          const prevUsernameLower = existing.username.toLowerCase();
          const nextUsername = ensureUniqueUsername(leg.username, existing.id);
          if (nextUsername.toLowerCase() !== prevUsernameLower) {
            delete store.usernameIndex[prevUsernameLower];
            existing.username = nextUsername;
            store.usernameIndex[nextUsername.toLowerCase()] = existing.id;
          }

          if (leg.firebaseUid && !firebaseUidInUse(leg.firebaseUid, existing.id)) {
            existing.firebaseUid = leg.firebaseUid;
          }
          if (leg.avatarUrl) existing.avatarUrl = leg.avatarUrl;
          if (leg.passwordHash && !existing.passwordHash) existing.passwordHash = leg.passwordHash;
          if (leg.browserRestoreHash && !existing.browserRestoreHash) {
            existing.browserRestoreHash = leg.browserRestoreHash;
          }
          existing.isAdmin = existing.email.toLowerCase() === ADMIN_EMAIL;
          existing.suspended = leg.suspended;
          existing.suspensionReason = leg.suspensionReason;
          existing.balances = { USDT: roundCrypto('USDT', leg.balanceUsdt) };
          existing.rainBalanceUsdt = roundCrypto('USDT', leg.rainBalanceUsdt);
          existing.bonusBalanceUsdt = roundCrypto('USDT', leg.bonusBalanceUsdt);
          if (leg.erc20Address || leg.bep20Address) {
            existing.depositAddresses = {
              ERC20: leg.erc20Address || existing.depositAddresses.ERC20,
              BEP20: leg.bep20Address || existing.depositAddresses.BEP20,
            };
          }
          existing.totalDepositedUsd = leg.totalDepositedUsd;
          existing.hasDeposited = leg.hasDeposited;
          existing.rainWagerRemainingUsd = leg.rainWagerRemainingUsd;
          existing.rainWagerTargetUsd = leg.rainWagerTargetUsd;
          existing.bonusWagerRemainingUsd = leg.bonusWagerRemainingUsd;
          existing.bonusWagerTargetUsd = leg.bonusWagerTargetUsd;
          existing.wagerCompletedUsd = leg.wagerCompletedUsd;
          existing.wagerLedger = leg.wagerLedger;
          existing.wagerMilestones = leg.wagerMilestones;
          existing.rainBypassRequirements = leg.rainBypassRequirements;
          existing.kyc = {
            ...existing.kyc,
            status: leg.kycStatus,
          };
          existing.twoFactor = {
            ...existing.twoFactor,
            enabled: existing.twoFactor.enabled || leg.twoFactorEnabled,
          };
          if (leg.clientSeed) existing.fairness.clientSeed = leg.clientSeed;
          if (leg.nonce > (existing.fairness.nonce || 0)) existing.fairness.nonce = leg.nonce;
          existing.theme = leg.theme;
          if (leg.createdAtMs > 0 && leg.createdAtMs < existing.createdAt) {
            existing.createdAt = leg.createdAtMs;
          }
          existing.lastActiveAt = Math.max(existing.lastActiveAt, leg.updatedAtMs || Date.now());
          await upsertUserDb(existing);
          restoredUsers += 1;
        }
      } else {
        const preferredId = leg.idCandidates.find(
          (c) => c.startsWith('usr_') && !store.users[c]
        );
        const newId = preferredId || `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const uniqueUsername = ensureUniqueUsername(leg.username);
        const serverSeed = generateServerSeed();
        const addrs =
          leg.erc20Address && leg.bep20Address
            ? { ERC20: leg.erc20Address, BEP20: leg.bep20Address }
            : generateDepositAddresses(newId);

        const newUser: UserRecord = {
          id: newId,
          username: uniqueUsername,
          avatarUrl: leg.avatarUrl,
          email: leg.email,
          authMethod: leg.authMethod,
          firebaseUid:
            leg.firebaseUid && !firebaseUidInUse(leg.firebaseUid) ? leg.firebaseUid : undefined,
          passwordHash: leg.passwordHash,
          browserRestoreHash: leg.browserRestoreHash,
          isAdmin: leg.email === ADMIN_EMAIL,
          suspended: leg.suspended,
          suspensionReason: leg.suspensionReason,
          balances: { USDT: roundCrypto('USDT', leg.balanceUsdt) },
          rainBalanceUsdt: roundCrypto('USDT', leg.rainBalanceUsdt),
          bonusBalanceUsdt: roundCrypto('USDT', leg.bonusBalanceUsdt),
          depositAddresses: addrs,
          totalDepositedUsd: leg.totalDepositedUsd,
          hasDeposited: leg.hasDeposited,
          depositWagerRemainingUsd: 0,
          rainWagerRemainingUsd: leg.rainWagerRemainingUsd,
          rainWagerTargetUsd: leg.rainWagerTargetUsd,
          bonusWagerRemainingUsd: leg.bonusWagerRemainingUsd,
          bonusWagerTargetUsd: leg.bonusWagerTargetUsd,
          wagerCompletedUsd: leg.wagerCompletedUsd,
          wagerLedger: leg.wagerLedger,
          rainBypassRequirements: leg.rainBypassRequirements,
          wagerMilestones: leg.wagerMilestones,
          kyc: { status: leg.kycStatus },
          twoFactor: {
            enabled: leg.twoFactorEnabled,
            recoveryCodeHashes: [],
          },
          fairness: {
            serverSeed,
            serverSeedHash: sha256Hex(serverSeed),
            clientSeed: leg.clientSeed || generateClientSeed(),
            nonce: leg.nonce,
            history: [],
          },
          theme: leg.theme,
          createdAt: leg.createdAtMs || Date.now(),
          lastActiveAt: leg.updatedAtMs || leg.createdAtMs || Date.now(),
        };

        store.users[newId] = newUser;
        store.emailIndex[newUser.email] = newId;
        store.usernameIndex[newUser.username.toLowerCase()] = newId;
        for (const cid of leg.idCandidates) {
          idRemap.set(cid, newId);
        }
        idRemap.set(newId, newId);
        await upsertUserDb(newUser);
        createdUsers += 1;
      }
    }

    // 2. Transactions (/admin_transactions + /players/{uid}/transactions)
    const rawTxs = [
      ...(Array.isArray(body.adminTransactions) ? body.adminTransactions : []),
      ...(Array.isArray(body.playerTransactions) ? body.playerTransactions : []),
    ];
    const txById = new Map<string, TransactionRecord>();
    for (const t of rawTxs) {
      const txId = String(t.id || t._docId || '').trim();
      const rawUid = String(t.userId || t._parentUid || t.playerId || '').trim();
      const mappedUid = idRemap.get(rawUid) || (store.users[rawUid] ? rawUid : '');
      if (!txId || !mappedUid || !store.users[mappedUid]) continue;

      const statusVal = t.status;
      const status: TransactionStatus | undefined =
        statusVal === 'pending' || statusVal === 'approved' || statusVal === 'rejected'
          ? statusVal
          : undefined;
      const walletVal = t.walletType;
      const walletType: WalletType | undefined =
        walletVal === 'main' || walletVal === 'rain' || walletVal === 'bonus'
          ? walletVal
          : undefined;

      txById.set(txId, {
        id: txId,
        userId: mappedUid,
        type: (typeof t.type === 'string' ? t.type : 'deposit') as TransactionRecord['type'],
        currency: 'USDT',
        network: typeof t.network === 'string' ? t.network : undefined,
        walletType,
        amount: safeNum(t.amount, 0),
        usdValue: safeNum(t.usdValue, Math.abs(safeNum(t.amount, 0))),
        details: typeof t.details === 'string' ? t.details.slice(0, 500) : '',
        status,
        address: typeof t.address === 'string' ? t.address : undefined,
        txHash: typeof t.txHash === 'string' ? t.txHash : undefined,
        reviewedAt: typeof t.reviewedAtMs === 'number' ? t.reviewedAtMs : undefined,
        reviewedBy: typeof t.reviewedBy === 'string' ? t.reviewedBy : undefined,
        adminNote: typeof t.adminNote === 'string' ? t.adminNote : undefined,
        createdAt: safeNum(t.createdAtMs, Date.now()),
      });
    }

    let importedTxs = 0;
    const existingTxIds = new Set(store.transactions.map((x) => x.id));
    for (const tx of txById.values()) {
      if (!existingTxIds.has(tx.id) || mode === 'overwrite') {
        await upsertTransactionDb(tx);
        if (!existingTxIds.has(tx.id)) {
          store.transactions.push(tx);
          existingTxIds.add(tx.id);
        } else {
          const idx = store.transactions.findIndex((x) => x.id === tx.id);
          if (idx >= 0) store.transactions[idx] = tx;
        }
        importedTxs += 1;
      }
    }
    store.transactions.sort((a, b) => b.createdAt - a.createdAt);

    // 3. Recent Bets
    const rawBets = Array.isArray(body.recentBets) ? body.recentBets : [];
    const existingBetIds = new Set(store.bets.map((b) => b.id));
    let importedBets = 0;
    for (const b of rawBets) {
      const betId = String(b.id || b._docId || '').trim();
      const rawUid = String(b.userId || '').trim();
      const mappedUid = idRemap.get(rawUid) || (store.users[rawUid] ? rawUid : '');
      if (!betId || !mappedUid || !store.users[mappedUid]) continue;

      const gameData =
        b.gameData && typeof b.gameData === 'object'
          ? (b.gameData as Record<string, unknown>)
          : safeJsonParse<Record<string, unknown>>(b.gameDataJson, {});

      const bet: BetRecord = {
        id: betId,
        userId: mappedUid,
        username:
          typeof b.username === 'string' && b.username.trim()
            ? b.username.trim()
            : store.users[mappedUid].username,
        avatarUrl: typeof b.avatarUrl === 'string' ? b.avatarUrl : store.users[mappedUid].avatarUrl,
        game: (typeof b.game === 'string' ? b.game : 'dice') as GameType,
        currency: 'USDT',
        walletType:
          b.walletType === 'rain' || b.walletType === 'bonus' ? b.walletType : 'main',
        betAmount: safeNum(b.betAmount, 0),
        betUsd: safeNum(b.betUsd, safeNum(b.betAmount, 0)),
        multiplier: safeNum(b.multiplier, 0),
        payoutAmount: safeNum(b.payoutAmount, 0),
        payoutUsd: safeNum(b.payoutUsd, safeNum(b.payoutAmount, 0)),
        profitAmount: safeNum(b.profitAmount, 0),
        won: Boolean(b.won),
        summary: typeof b.summary === 'string' ? b.summary : '',
        serverSeedHash: typeof b.serverSeedHash === 'string' ? b.serverSeedHash : '',
        serverSeedRevealed:
          typeof b.serverSeedRevealed === 'string' ? b.serverSeedRevealed : undefined,
        clientSeed: typeof b.clientSeed === 'string' ? b.clientSeed : '',
        nonce: Math.trunc(safeNum(b.nonce, 0)),
        gameData,
        createdAt: safeNum(b.createdAtMs, Date.now()),
      };

      if (!existingBetIds.has(bet.id) || mode === 'overwrite') {
        await upsertBetDb(bet);
        if (!existingBetIds.has(bet.id)) {
          store.bets.push(bet);
          existingBetIds.add(bet.id);
        }
        importedBets += 1;
      }
    }
    store.bets.sort((a, b) => b.createdAt - a.createdAt);
    if (store.bets.length > 200) store.bets = store.bets.slice(0, 200);

    // 4. Support Messages
    const rawSupport = Array.isArray(body.supportMessages) ? body.supportMessages : [];
    const existingSupIds = new Set(store.supportMessages.map((m) => m.id));
    let importedSupport = 0;
    for (const m of rawSupport) {
      const msgId = String(m.id || m._docId || '').trim();
      const rawUid = String(m.userId || m._parentUid || m.playerId || '').trim();
      const mappedUid = idRemap.get(rawUid) || (store.users[rawUid] ? rawUid : rawUid);
      if (!msgId || !mappedUid) continue;
      const msg: SupportMessage = {
        id: msgId,
        userId: mappedUid,
        username:
          typeof m.username === 'string' && m.username.trim()
            ? m.username.trim()
            : store.users[mappedUid]?.username || 'Player',
        avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : undefined,
        senderRole: m.senderRole === 'admin' ? 'admin' : 'user',
        senderName:
          typeof m.senderName === 'string' && m.senderName.trim() ? m.senderName.trim() : 'Player',
        text: typeof m.text === 'string' ? m.text : '',
        readByAdmin: Boolean(m.readByAdmin),
        readByUser: Boolean(m.readByUser),
        createdAt: safeNum(m.createdAtMs, Date.now()),
      };
      if (!msg.text) continue;
      if (!existingSupIds.has(msg.id) || mode === 'overwrite') {
        await upsertSupportMessageDb(msg);
        if (!existingSupIds.has(msg.id)) {
          store.supportMessages.push(msg);
          existingSupIds.add(msg.id);
        }
        importedSupport += 1;
      }
    }
    store.supportMessages.sort((a, b) => a.createdAt - b.createdAt);

    // 5. Chat Messages
    const rawChat = Array.isArray(body.chatMessages) ? body.chatMessages : [];
    const existingChatIds = new Set(store.chatMessages.map((m) => m.id));
    let importedChat = 0;
    for (const m of rawChat) {
      const msgId = String(m.id || m._docId || '').trim();
      const rawUid = String(m.userId || '').trim();
      const mappedUid = idRemap.get(rawUid) || rawUid || 'system';
      if (!msgId || typeof m.text !== 'string' || !m.text.trim()) continue;
      const meta =
        m.meta && typeof m.meta === 'object'
          ? (m.meta as Record<string, unknown>)
          : safeJsonParse<Record<string, unknown> | undefined>(m.metaJson, undefined);
      const chatMsg: ChatMessage = {
        id: msgId,
        userId: mappedUid,
        username: typeof m.username === 'string' && m.username.trim() ? m.username.trim() : 'Player',
        avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : undefined,
        isAdmin: Boolean(m.isAdmin),
        type: (typeof m.type === 'string' ? m.type : 'user') as ChatMessage['type'],
        text: m.text.trim().slice(0, 600),
        meta,
        createdAt: safeNum(m.createdAtMs, Date.now()),
      };
      if (!existingChatIds.has(chatMsg.id)) {
        await upsertChatMessageDb(chatMsg);
        store.chatMessages.push(chatMsg);
        existingChatIds.add(chatMsg.id);
        importedChat += 1;
      }
    }
    store.chatMessages.sort((a, b) => a.createdAt - b.createdAt);
    if (store.chatMessages.length > 200) {
      store.chatMessages = store.chatMessages.slice(-200);
    }

    // 6. Bots
    const rawBots = Array.isArray(body.bots) ? body.bots : [];
    let importedBots = 0;
    for (const b of rawBots) {
      const botId = String(b.id || b._docId || '').trim();
      const username = typeof b.username === 'string' ? b.username.trim() : '';
      if (!botId || !username) continue;
      const bot: BotUserRecord = {
        id: botId,
        username,
        avatarUrl: typeof b.avatarUrl === 'string' ? b.avatarUrl : pickRandomBotAvatar(),
        rainAmountUsd: safeNum(b.rainAmountUsd, 0),
        chatEnabled: b.chatEnabled !== false,
        rainEnabled: b.rainEnabled !== false,
        customPhrases: Array.isArray(b.customPhrases)
          ? b.customPhrases.filter((p): p is string => typeof p === 'string')
          : undefined,
        createdAt: safeNum(b.createdAtMs, Date.now()),
      };
      if (!store.bots[bot.id] || mode === 'overwrite') {
        store.bots[bot.id] = bot;
        await upsertBotDb(bot);
        importedBots += 1;
      }
    }

    // 7. Promo Banners
    const rawBanners = Array.isArray(body.promoBanners) ? body.promoBanners : [];
    let importedBanners = 0;
    for (const b of rawBanners) {
      const id = String(b.id || b._docId || '').trim();
      const title = typeof b.title === 'string' ? b.title.trim() : '';
      if (!id || !title) continue;
      const banner: PromoBannerConfig = {
        id,
        enabled: b.enabled !== false,
        badge: typeof b.badge === 'string' ? b.badge : 'PROMO',
        title,
        subtitle: typeof b.subtitle === 'string' ? b.subtitle : '',
        ctaText: typeof b.ctaText === 'string' ? b.ctaText : 'Deposit Now',
        ctaTarget: sanitizePromoTarget(b.ctaTarget),
        accentColor:
          b.accentColor === 'amber'
            ? 'amber'
            : b.accentColor === 'aurora'
              ? 'aurora'
              : 'emerald',
        createdAt: safeNum(b.createdAtMs, Date.now()),
        updatedAt: Date.now(),
      };
      const idx = store.promoBanners.findIndex((x) => x.id === id);
      if (idx === -1 || mode === 'overwrite') {
        await upsertPromoBannerDb(banner);
        if (idx === -1) store.promoBanners.push(banner);
        else store.promoBanners[idx] = banner;
        importedBanners += 1;
      }
    }

    // 8. Deposit Currencies
    const rawCurs = Array.isArray(body.depositCurrencies) ? body.depositCurrencies : [];
    let importedCurrencies = 0;
    for (const c of rawCurs) {
      const id = String(c.id || c._docId || '').trim();
      const symbol = typeof c.symbol === 'string' ? c.symbol.trim().toUpperCase() : '';
      const address = typeof c.address === 'string' ? c.address.trim() : '';
      if (!id || !symbol || address.length < 10) continue;
      const cur: DepositCurrencyConfig = {
        id,
        symbol,
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : symbol,
        network: typeof c.network === 'string' && c.network.trim() ? c.network.trim() : 'ERC20',
        address,
        usdRate: Math.max(0.0001, safeNum(c.usdRate, 1)),
        minDepositUsd: Math.max(0.1, safeNum(c.minDepositUsd, 1)),
        enabled: c.enabled !== false,
        isDefault: Boolean(c.isDefault),
        createdAt: safeNum(c.createdAtMs, Date.now()),
        updatedAt: Date.now(),
      };
      const idx = store.depositCurrencies.findIndex((x) => x.id === id);
      if (idx === -1 || mode === 'overwrite') {
        await upsertDepositCurrencyDb(cur);
        if (idx === -1) store.depositCurrencies.push(cur);
        else store.depositCurrencies[idx] = cur;
        importedCurrencies += 1;
      }
    }
    store.depositCurrencies = ensureDefaultDepositCurrencies(store.depositCurrencies);

    // 9. Cash Codes
    const rawCodes = Array.isArray(body.cashCodes) ? body.cashCodes : [];
    let importedCashCodes = 0;
    for (const cc of rawCodes) {
      const rawId = String(cc.id || cc._docId || '').trim();
      const codeStr = typeof cc.code === 'string' ? cc.code.trim().toUpperCase() : '';
      if (!rawId || !codeStr) continue;
      const existingByCode = store.cashCodes.find((x) => x.code.toUpperCase() === codeStr);
      const targetId = existingByCode ? existingByCode.id : rawId;
      const parsedClaims = Array.isArray(cc.claims)
        ? (cc.claims as CashCodeClaim[])
        : safeJsonParse<CashCodeClaim[]>(cc.claimsJson, []);
      const remappedClaims = parsedClaims.map((cl) => ({
        ...cl,
        userId: idRemap.get(cl.userId) || cl.userId,
      }));
      const codeRec: CashCodeRecord = {
        id: targetId,
        code: codeStr,
        amountUsdt: safeNum(cc.amountUsdt, 1),
        maxUses: Math.max(1, Math.trunc(safeNum(cc.maxUses, 1))),
        wagerMultiplier: Math.max(0, safeNum(cc.wagerMultiplier, 0)),
        note: typeof cc.note === 'string' ? cc.note : undefined,
        enabled: cc.enabled !== false,
        expiresAt: typeof cc.expiresAtMs === 'number' ? cc.expiresAtMs : null,
        claims: remappedClaims,
        createdAt: safeNum(cc.createdAtMs, Date.now()),
        updatedAt: Date.now(),
      };
      if (!existingByCode || mode === 'overwrite') {
        await upsertCashCodeDb(codeRec);
        const idx = store.cashCodes.findIndex((x) => x.id === targetId);
        if (idx === -1) store.cashCodes.unshift(codeRec);
        else store.cashCodes[idx] = codeRec;
        importedCashCodes += 1;
      }
    }

    // 10. Platform Config & Rain State
    let importedPlatform = false;
    if (body.platformConfig && typeof body.platformConfig === 'object') {
      const pc = body.platformConfig;
      const edges = safeJsonParse<GameHouseEdges>(pc.gameHouseEdgesJson, {});
      store.rainConfig = {
        ...store.rainConfig,
        rewardPercent: safeNum(pc.rewardPercent, store.rainConfig.rewardPercent),
        minBalanceUsd: safeNum(pc.minBalanceUsd, store.rainConfig.minBalanceUsd),
        maxClaimUsd: safeNum(pc.maxClaimUsd, store.rainConfig.maxClaimUsd),
        dropIntervalMinutes: Math.trunc(
          safeNum(pc.dropIntervalMinutes, store.rainConfig.dropIntervalMinutes)
        ),
        claimWindowMinutes: Math.trunc(
          safeNum(pc.claimWindowMinutes, store.rainConfig.claimWindowMinutes)
        ),
        autoRainEnabled:
          typeof pc.autoRainEnabled === 'boolean'
            ? pc.autoRainEnabled
            : store.rainConfig.autoRainEnabled,
        wagerRainEnabled:
          typeof pc.wagerRainEnabled === 'boolean'
            ? pc.wagerRainEnabled
            : store.rainConfig.wagerRainEnabled,
        wagerRainPotUsd: safeNum(pc.wagerRainPotUsd, store.rainConfig.wagerRainPotUsd ?? 5),
        wagerRainMinWagerUsd: safeNum(
          pc.wagerRainMinWagerUsd,
          store.rainConfig.wagerRainMinWagerUsd ?? 1000
        ),
        wagerRainMinOdd: safeNum(pc.wagerRainMinOdd, store.rainConfig.wagerRainMinOdd ?? 1.2),
        wagerRainLookbackDays: Math.trunc(
          safeNum(pc.wagerRainLookbackDays, store.rainConfig.wagerRainLookbackDays ?? 7)
        ),
        wagerRainIntervalMinutes: Math.trunc(
          safeNum(pc.wagerRainIntervalMinutes, store.rainConfig.wagerRainIntervalMinutes ?? 60)
        ),
        wagerRainJoinWindowMinutes: Math.trunc(
          safeNum(
            pc.wagerRainJoinWindowMinutes,
            store.rainConfig.wagerRainJoinWindowMinutes ?? 5
          )
        ),
        gameHouseEdges: sanitizeGameHouseEdges(edges, store.rainConfig.gameHouseEdges),
      };
      importedPlatform = true;
    }

    if (body.rainState && typeof body.rainState === 'object') {
      const rs = body.rainState;
      const oldRainHist = safeJsonParse<RainRound[]>(rs.rainHistoryJson, []);
      for (const r of oldRainHist) {
        if (!r?.roundId) continue;
        await upsertRainRoundDb(r);
        if (!store.rainHistory.some((x) => x.roundId === r.roundId)) {
          store.rainHistory.push(r);
        }
      }
      store.rainHistory = store.rainHistory
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 30);

      const oldWagerHist = safeJsonParse<RainRound[]>(rs.wagerRainHistoryJson, []);
      for (const r of oldWagerHist) {
        if (!r?.roundId) continue;
        await upsertRainRoundDb(r);
        if (!store.wagerRainHistory.some((x) => x.roundId === r.roundId)) {
          store.wagerRainHistory.push(r);
        }
      }
      store.wagerRainHistory = store.wagerRainHistory
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 30);

      const oldCoinDrops = safeJsonParse<CoinDropRecord[]>(rs.coinDropsJson, []);
      for (const cd of oldCoinDrops) {
        if (!cd?.id) continue;
        await upsertCoinDropDb(cd);
        if (!store.coinDrops.some((x) => x.id === cd.id)) store.coinDrops.push(cd);
      }

      const oldTriviaDrops = safeJsonParse<TriviaDropRecord[]>(rs.triviaDropsJson, []);
      for (const td of oldTriviaDrops) {
        if (!td?.id) continue;
        await upsertTriviaDropDb(td);
        if (!store.triviaDrops.some((x) => x.id === td.id)) store.triviaDrops.push(td);
      }

      const oldRaces = safeJsonParse<WagerRaceRecord[]>(rs.wagerRacesJson, []);
      for (const wr of oldRaces) {
        if (!wr?.id) continue;
        await upsertWagerRaceDb(wr);
        if (!store.wagerRaces.some((x) => x.id === wr.id)) store.wagerRaces.push(wr);
      }

      if (typeof rs.pinnedChatMessageId === 'string' && rs.pinnedChatMessageId) {
        store.pinnedChatMessageId = rs.pinnedChatMessageId;
      }
      importedPlatform = true;
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'FIRESTORE_LEGACY_IMPORT',
      reason: `Imported from Firestore (${mode}): +${createdUsers} new users, ${restoredUsers} restored users, ${importedTxs} txs, ${importedBets} bets, ${importedSupport} support, ${importedCashCodes} cash codes`,
    });

    await persistPlatformStateNow();
    saveNow();
    markAdminSyncNeeded();
    broadcastRainState();
    broadcastPromoBanners();
    broadcastDepositCurrencies();
    broadcastWagerRaces();

    res.json({
      ok: true,
      imported: {
        createdUsers,
        restoredUsers,
        transactions: importedTxs,
        bets: importedBets,
        supportMessages: importedSupport,
        chatMessages: importedChat,
        bots: importedBots,
        promoBanners: importedBanners,
        depositCurrencies: importedCurrencies,
        cashCodes: importedCashCodes,
        platformRestored: importedPlatform,
      },
    });
  });

  // Manual Full Flush to Cloud SQL PostgreSQL (immediate force-save of all state)
  router.post('/admin/flush-db', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    await ensureDbLoaded();

    await persistPlatformStateNow();

    const userList = Object.values(store.users);
    for (const u of userList) {
      await upsertUserDb(u);
    }

    const botList = Object.values(store.bots);
    for (const b of botList) {
      await upsertBotDb(b);
    }

    for (const banner of store.promoBanners) {
      await upsertPromoBannerDb(banner);
    }

    for (const cur of store.depositCurrencies) {
      await upsertDepositCurrencyDb(cur);
    }

    for (const code of store.cashCodes) {
      await upsertCashCodeDb(code);
    }

    for (const drop of store.coinDrops) {
      await upsertCoinDropDb(drop);
    }

    for (const trivia of store.triviaDrops) {
      await upsertTriviaDropDb(trivia);
    }

    for (const race of store.wagerRaces) {
      await upsertWagerRaceDb(race);
    }

    const roundsMap = new Map<string, RainRound>();
    if (store.currentRainRound) roundsMap.set(store.currentRainRound.roundId, store.currentRainRound);
    for (const r of store.rainHistory) roundsMap.set(r.roundId, r);
    if (store.currentWagerRainRound) {
      roundsMap.set(store.currentWagerRainRound.roundId, store.currentWagerRainRound);
    }
    for (const r of store.wagerRainHistory) roundsMap.set(r.roundId, r);
    for (const r of roundsMap.values()) {
      await upsertRainRoundDb(r);
    }

    for (const tx of store.transactions) {
      if (store.users[tx.userId]) {
        await upsertTransactionDb(tx);
      }
    }

    for (const bet of store.bets) {
      if (store.users[bet.userId]) {
        await upsertBetDb(bet);
      }
    }

    for (const msg of store.chatMessages) {
      await upsertChatMessageDb(msg);
    }

    for (const msg of store.supportMessages) {
      await upsertSupportMessageDb(msg);
    }

    for (const [docHash, userId] of Object.entries(store.kycDocumentHashes)) {
      await upsertKycHashDb(docHash, userId);
    }

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'MANUAL_DB_FLUSH',
      reason: `Flushed ${userList.length} users, ${store.transactions.length} txs, ${store.bets.length} bets, ${store.cashCodes.length} cash codes, ${store.chatMessages.length} chat msgs to PostgreSQL`,
    });

    res.json({
      ok: true,
      savedAt: Date.now(),
      counts: {
        users: userList.length,
        transactions: store.transactions.length,
        bets: store.bets.length,
        cashCodes: store.cashCodes.length,
        bots: botList.length,
        promoBanners: store.promoBanners.length,
        depositCurrencies: store.depositCurrencies.length,
        chatMessages: store.chatMessages.length,
        supportMessages: store.supportMessages.length,
      },
    });
  });

  // =======================
  // ADMIN EMAIL ALERTS & PROMOTIONAL CAMPAIGNS
  // =======================
  router.get('/admin/emails/status', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const refresh = req.query.refresh === '1';
    const provider = await getDetailedEmailProviderStatus(refresh);
    res.json({
      provider,
      logs: (store.emailLogs || []).slice(0, 150),
    });
  });

  router.post('/admin/emails/test', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { recipientEmail } = (req.body || {}) as { recipientEmail?: string };
    const cleanEmail = (recipientEmail || admin.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid recipient email address.' });
      return;
    }

    const result = await sendTestEmail(cleanEmail);
    await appendAdminLog({
      adminEmail: admin.email,
      action: 'SEND_TEST_EMAIL',
      reason: `${cleanEmail} -> ${result.status} (${result.provider})`,
    });
    res.json({
      ok: true,
      ...result,
      providerInfo: getEmailProviderStatus(),
      logs: (store.emailLogs || []).slice(0, 150),
    });
  });

  router.post('/admin/emails/send-promotion', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const { badge, subject, headline, message, promoCode, ctaLabel, audience } =
      (req.body || {}) as {
        badge?: string;
        subject?: string;
        headline?: string;
        message?: string;
        promoCode?: string;
        ctaLabel?: string;
        audience?: 'all' | 'deposited' | 'no_deposit';
      };

    const cleanSubject = (subject || '').trim().slice(0, 140);
    const cleanHeadline = (headline || '').trim().slice(0, 140);
    const cleanMessage = (message || '').trim().slice(0, 2000);
    const cleanBadge = (badge || 'PROMOTION').trim().slice(0, 40) || 'PROMOTION';
    const cleanCode = (promoCode || '').trim().toUpperCase().slice(0, 32) || undefined;
    const cleanCta = (ctaLabel || '').trim().slice(0, 40) || undefined;
    const cleanAudience: 'all' | 'deposited' | 'no_deposit' =
      audience === 'deposited' || audience === 'no_deposit' ? audience : 'all';

    if (!cleanSubject || !cleanHeadline || !cleanMessage) {
      res.status(400).json({ error: 'Subject, headline, and message body are required.' });
      return;
    }

    const summary = await sendPromotionEmailBroadcast({
      badge: cleanBadge,
      subject: cleanSubject,
      headline: cleanHeadline,
      message: cleanMessage,
      promoCode: cleanCode,
      ctaLabel: cleanCta,
      audience: cleanAudience,
    });

    await appendAdminLog({
      adminEmail: admin.email,
      action: 'SEND_PROMO_EMAIL_BLAST',
      reason: `"${cleanSubject}" (${cleanAudience}) -> ${summary.sent} sent, ${summary.queuedNoProvider} queued, ${summary.skippedOptOut} skipped`,
    });

    res.json({
      ok: true,
      summary,
      providerInfo: getEmailProviderStatus(),
      logs: (store.emailLogs || []).slice(0, 150),
    });
  });


  // =======================
  // HOURDROP P2P POKER
  // =======================
  // ---- Multi-table tournaments (6-max tables, up to 60 players) ----
  const mttViewerId = async (req: AuthedRequest): Promise<string | null> => {
    try {
      const resolved = await resolveUserFromToken(extractSessionToken(req));
      return resolved ? resolved.user.id : null;
    } catch {
      return null;
    }
  };

  router.get('/poker/mtt', (_req: AuthedRequest, res: Response) => {
    res.json({ tournaments: listMttSummaries() });
  });

  router.get('/poker/mtt/:idOrCode', async (req: AuthedRequest, res: Response) => {
    const m = findMtt(String(req.params.idOrCode || ''));
    if (!m) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    res.json({ tournament: getMttDetail(m, await mttViewerId(req)) });
  });

  router.post('/poker/mtt', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const b = (req.body || {}) as Record<string, any>;
    const result = await createMtt(user, {
      name: String(b.name ?? ''),
      buyIn: b.buyIn !== undefined ? Number(b.buyIn) : undefined,
      startingStack: b.startingStack !== undefined ? Number(b.startingStack) : undefined,
      guaranteedPrize: b.guaranteedPrize !== undefined ? Number(b.guaranteedPrize) : undefined,
      blindIntervalMinutes: b.blindIntervalMinutes !== undefined ? Number(b.blindIntervalMinutes) : undefined,
      maxPlayers: b.maxPlayers !== undefined ? Number(b.maxPlayers) : undefined,
      payoutSplits: b.payoutSplits,
      passcode: typeof b.passcode === 'string' ? b.passcode : undefined,
      startsAt: typeof b.startsAt === 'string' ? b.startsAt : null,
      reqMinDepositUsd: b.reqMinDepositUsd !== undefined ? Number(b.reqMinDepositUsd) : undefined,
      reqMinWagerUsd: b.reqMinWagerUsd !== undefined ? Number(b.reqMinWagerUsd) : undefined,
      reqWagerWindowHours: b.reqWagerWindowHours !== undefined ? Number(b.reqWagerWindowHours) : undefined,
    });
    if (!result.ok || !result.mtt) {
      res.status(400).json({ error: result.error ?? 'Could not create tournament.' });
      return;
    }
    res.json({ tournament: getMttDetail(result.mtt, user.id), tournaments: listMttSummaries(), user: sanitizeUserForClient(user) });
  });

  const mttAction = (
    run: (m: NonNullable<ReturnType<typeof findMtt>>, user: NonNullable<AuthedRequest['authUser']>, req: AuthedRequest) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string },
  ) => async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const m = findMtt(String(req.params.id || ''));
    if (!m) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const result = await run(m, user, req);
    if (!result.ok) {
      res.status(400).json({ error: result.error ?? 'Request failed.' });
      return;
    }
    res.json({ tournament: getMttDetail(m, user.id), tournaments: listMttSummaries(), user: sanitizeUserForClient(user) });
  };

  router.post('/poker/mtt/:id/register', requireAuth, mttAction((m, u, r) =>
    registerMtt(m, u, typeof r.body?.passcode === 'string' ? r.body.passcode : undefined)));
  router.post('/poker/mtt/:id/add-player', requireAdmin, mttAction((m, u, r) =>
    addMttPlayer(m, u, String(r.body?.username ?? ''))));
  router.post('/poker/mtt/:id/unregister', requireAuth, mttAction((m, u) => unregisterMtt(m, u)));
  router.post('/poker/mtt/:id/start', requireAuth, mttAction((m, u) => startMttNow(m, u)));
  router.post('/poker/mtt/:id/cancel', requireAuth, mttAction((m, u) => cancelMtt(m, u)));

  router.get('/poker/tables', (_req: AuthedRequest, res: Response) => {
    res.json({ tables: listPokerTableSummaries() });
  });

  router.get('/poker/tables/:idOrCode', async (req: AuthedRequest, res: Response) => {
    const token = extractSessionToken(req);
    let viewerId: string | null = null;
    try {
      const resolved = await resolveUserFromToken(token);
      if (resolved) viewerId = resolved.user.id;
    } catch {
      // Optional auth for spectating
    }
    const table = findPokerTable(String(req.params.idOrCode || ''));
    if (!table) {
      res.status(404).json({ error: 'Poker table or tournament not found.' });
      return;
    }
    res.json({ table: getPublicPokerTableDetail(table, viewerId) });
  });

  router.post('/poker/tables/tournament', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = (req.body || {}) as {
      name?: string;
      variant?: PokerTableVariant;
      smallBlind?: number;
      bigBlind?: number;
      startingStack?: number;
      tournamentBuyIn?: number;
      guaranteedPrize?: number;
      payoutSplits?: number[];
      blindIntervalMinutes?: number;
      maxSeats?: number;
      passcode?: string;
      startsAt?: string;
    };
    const guaranteedPrize = Math.max(0, Number(body.guaranteedPrize ?? 0));
    const result = await createPokerTableForUser({
      name: String(body.name ?? ''),
      kind: 'tournament',
      variant: body.variant === 'all_in_fold' ? 'all_in_fold' : 'texas_holdem',
      isOfficial: false,
      isPromotional: false,
      createdBy: user,
      smallBlind: Number(body.smallBlind ?? 25),
      bigBlind: Number(body.bigBlind ?? 50),
      startingStack: Number(body.startingStack ?? 3000),
      tournamentBuyIn: Number(body.tournamentBuyIn ?? 0),
      guaranteedPrize,
      blindIntervalMinutes: Number(body.blindIntervalMinutes ?? 5),
      maxSeats: Number(body.maxSeats ?? 6),
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
      hostFundedPrize: guaranteedPrize > 0,
      payoutSplits: body.payoutSplits,
      startsAt: typeof body.startsAt === 'string' && body.startsAt ? body.startsAt : null,
    });
    if (!result.ok || !result.table) {
      res.status(400).json({ error: result.error ?? 'Could not create tournament.' });
      return;
    }
    res.status(201).json({
      table: getPublicPokerTableDetail(result.table, user.id),
      tables: listPokerTableSummaries(),
      user: sanitizeUserForClient(user),
    });
  });

  router.post('/poker/tables/cash', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = (req.body || {}) as {
      name?: string;
      variant?: PokerTableVariant;
      smallBlind?: number;
      bigBlind?: number;
      minBuyIn?: number;
      maxBuyIn?: number;
      maxSeats?: number;
    };
    const bb = Number(body.bigBlind ?? 1);
    const result = await createPokerTableForUser({
      name: String(body.name ?? ''),
      kind: 'cash',
      variant: body.variant === 'all_in_fold' ? 'all_in_fold' : 'texas_holdem',
      isOfficial: false,
      isPromotional: false,
      createdBy: user,
      smallBlind: Number(body.smallBlind ?? 0.5),
      bigBlind: bb,
      minBuyIn: Number(body.minBuyIn ?? bb * 20),
      maxBuyIn: Number(body.maxBuyIn ?? bb * 100),
      maxSeats: Number(body.maxSeats ?? 6),
    });
    if (!result.ok || !result.table) {
      res.status(400).json({ error: result.error ?? 'Could not open cash table.' });
      return;
    }
    res.status(201).json({
      table: getPublicPokerTableDetail(result.table, user.id),
      tables: listPokerTableSummaries(),
    });
  });

  router.post('/poker/tables/:id/join', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const table = findPokerTable(String(req.params.id || ''));
    if (!table) {
      res.status(404).json({ error: 'Poker table not found.' });
      return;
    }
    if (table.kind === 'cash') {
      const buyInAmount = Number(req.body?.buyInAmount ?? table.minBuyIn);
      const seatIndex = req.body?.seatIndex !== undefined ? Number(req.body.seatIndex) : undefined;
      const result = await joinPokerCashTable(table.id, user, buyInAmount, seatIndex);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
    } else {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : undefined;
      const result = await registerForPokerTournament(table.id, user, passcode);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
    }
    res.json({
      table: getPublicPokerTableDetail(table, user.id),
      tables: listPokerTableSummaries(),
      user: sanitizeUserForClient(user),
    });
  });

  router.post('/poker/tables/:id/leave', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const table = findPokerTable(String(req.params.id || ''));
    if (!table) {
      res.status(404).json({ error: 'Poker table not found.' });
      return;
    }
    const result =
      table.kind === 'cash'
        ? await leavePokerCashTable(table.id, user)
        : await unregisterFromPokerTournament(table.id, user);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      table: getPublicPokerTableDetail(table, user.id),
      tables: listPokerTableSummaries(),
      user: sanitizeUserForClient(user),
    });
  });

  router.post('/poker/tables/:id/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const table = findPokerTable(String(req.params.id || ''));
    if (!table) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const result = startPokerTournamentNow(table.id, user);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      table: getPublicPokerTableDetail(table, user.id),
      tables: listPokerTableSummaries(),
    });
  });

  router.post('/poker/tables/:id/action', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const action = String(req.body?.action ?? '') as PokerActionType;
    if (!['fold', 'check', 'call', 'bet', 'raise', 'all_in'].includes(action)) {
      res.status(400).json({ error: 'Invalid poker action.' });
      return;
    }
    const raiseToAmount =
      req.body?.raiseToAmount !== undefined ? Number(req.body.raiseToAmount) : undefined;
    const result = performPokerAction(String(req.params.id), user.id, action, raiseToAmount);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const table = findPokerTable(String(req.params.id))!;
    res.json({ table: getPublicPokerTableDetail(table, user.id) });
  });

  router.post('/poker/admin/tables', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const body = (req.body || {}) as {
      name?: string;
      kind?: PokerTableKind;
      variant?: PokerTableVariant;
      isOfficial?: boolean;
      isPromotional?: boolean;
      promoNote?: string;
      smallBlind?: number;
      bigBlind?: number;
      minBuyIn?: number;
      maxBuyIn?: number;
      startingStack?: number;
      tournamentBuyIn?: number;
      guaranteedPrize?: number;
      blindIntervalMinutes?: number;
      maxSeats?: number;
      passcode?: string;
      payoutSplits?: number[];
      startsAt?: string;
      reqMinDepositUsd?: number;
      reqMinWagerUsd?: number;
      reqWagerWindowHours?: number;
    };
    const kind: PokerTableKind = body.kind === 'tournament' ? 'tournament' : 'cash';
    const result = await createPokerTableForUser({
      name: String(body.name ?? ''),
      kind,
      variant: body.variant === 'all_in_fold' ? 'all_in_fold' : 'texas_holdem',
      isOfficial: body.isOfficial !== false,
      isPromotional: Boolean(body.isPromotional),
      promoNote: body.promoNote,
      createdBy: admin,
      smallBlind: Number(body.smallBlind ?? (kind === 'tournament' ? 25 : 0.5)),
      bigBlind: Number(body.bigBlind ?? (kind === 'tournament' ? 50 : 1)),
      minBuyIn: body.minBuyIn !== undefined ? Number(body.minBuyIn) : undefined,
      maxBuyIn: body.maxBuyIn !== undefined ? Number(body.maxBuyIn) : undefined,
      startingStack: body.startingStack !== undefined ? Number(body.startingStack) : 3000,
      tournamentBuyIn: body.tournamentBuyIn !== undefined ? Number(body.tournamentBuyIn) : 10,
      guaranteedPrize: body.guaranteedPrize !== undefined ? Number(body.guaranteedPrize) : 0,
      blindIntervalMinutes:
        body.blindIntervalMinutes !== undefined ? Number(body.blindIntervalMinutes) : 4,
      maxSeats: Number(body.maxSeats ?? 6),
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
      hostFundedPrize: false,
      payoutSplits: body.payoutSplits,
      startsAt: typeof body.startsAt === 'string' && body.startsAt ? body.startsAt : null,
      reqMinDepositUsd: body.reqMinDepositUsd !== undefined ? Number(body.reqMinDepositUsd) : undefined,
      reqMinWagerUsd: body.reqMinWagerUsd !== undefined ? Number(body.reqMinWagerUsd) : undefined,
      reqWagerWindowHours: body.reqWagerWindowHours !== undefined ? Number(body.reqWagerWindowHours) : undefined,
    });
    if (!result.ok || !result.table) {
      res.status(400).json({ error: result.error ?? 'Failed to publish poker table.' });
      return;
    }
    res.status(201).json({
      table: getPublicPokerTableDetail(result.table, admin.id),
      tables: listPokerTableSummaries(),
    });
  });

  router.delete('/poker/admin/tables/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const result = await adminDeletePokerTable(String(req.params.id || ''));
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ok: true, tables: listPokerTableSummaries() });
  });

  router.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    const e = err as { message?: string; cause?: { message?: string }; code?: string };
    // log only a short message: database errors embed the full query parameters (private user data)
    const msg = String(e?.cause?.message || e?.message || err).split('\n')[0].slice(0, 200);
    console.error(`[API] ${req.method} ${req.originalUrl.split('?')[0]} failed: ${msg}`);
    if (res.headersSent) {
      next(err);
      return;
    }
    const dbDown = /connection|terminated|ECONN|timeout/i.test(msg);
    res.status(dbDown ? 503 : 500).json({
      error: dbDown ? 'Temporary database hiccup. Please try again.' : 'Something went wrong. Please try again.',
    });
  });

  mountApiPort(router, {
    requireAuth,
    requireAdmin,
    logAdmin: (who, action, reason) => appendAdminLog({ adminEmail: who, action, reason }),
  });

  return router;
}
