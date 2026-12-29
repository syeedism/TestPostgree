import { aiBrainName } from './server/claudeBrain.ts';
import { refundUnfinishedChatGames } from './server/chatGames.ts';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { verifySessionToken } from './server/cryptoUtils.ts';
import { createApiRouter } from './server/routes.ts';
import { registerTelegramWebhook } from './server/telegramInbox.ts';
import { registerTelegramAdminWebhook } from './server/telegramAdminBot.ts';
import { acquireLeaderLock, releaseLeaderLock } from './server/leaderLock.ts';
import { flushTrackedDbWrites } from './src/db/writeTracker.ts';
import {
  getOnlineUserCount,
  getWagerRaceSummaries,
  reconcileSchedulersNow,
  registerWsClient,
  startRainScheduler,
  unregisterWsClient,
  updateWsClientUser,
} from './server/rainEngine.ts';
import { startOnchainDepositWatcher } from './server/onchainVerifier.ts';
import { startHdWalletWorker } from './server/hdWallet.ts';
import { startChainsWorker } from './server/hdChains.ts';
import { listLudoLobbySummaries } from './server/ludoEngine.ts';
import { startPokerTurnWatchdog } from './server/pokerEngine.ts';
import { hydratePokerState, startPokerMttWatchdog } from './server/pokerMtt.ts';
import { startFuturesWatchdog } from './server/futuresEngine.ts';
import { startUserCashCodeSweep } from './server/userCashCodes.ts';
import { attachStreamPeer, streamHub } from './server/liveStreams.ts';
import {
  deleteExpiredSessionsDb,
  getSessionByTokenDb,
} from './src/db/repository.ts';
import {
  DEFAULT_SITE_SETTINGS,
  ensureDbLoaded,
  getPinnedChatMessage,
  persistPlatformStateNow,
  sanitizeTriviaForClient,
  SERVER_BOOT_ID,
  store,
} from './server/store.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env['PORT'] || 3000);
const isProd = process.env.NODE_ENV === 'production';

function extractCookieToken(cookieHeader?: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== 'valence_sid') continue;
    const val = part.slice(eqIdx + 1).trim();
    try {
      return decodeURIComponent(val) || null;
    } catch {
      return val || null;
    }
  }
  return null;
}

async function resolveWsTokenUserId(token: string | null | undefined): Promise<string | undefined> {
  if (!token) return undefined;
  const payload = verifySessionToken(token);
  if (!payload || payload.stage !== 'full') return undefined;
  const dbSess = await getSessionByTokenDb(token).catch(() => null);
  if (!dbSess || dbSess.stage !== 'full') return undefined;
  return store.users[dbSess.userId] ? dbSess.userId : undefined;
}

process.on('unhandledRejection', (reason) => {
  const e = reason as { message?: string; cause?: { message?: string } };
  // short message only: database errors embed the full query parameters (private user data)
  console.error('[unhandledRejection]', String(e?.cause?.message || e?.message || reason).split('\n')[0].slice(0, 200));
});

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // The port opens right away (so the host sees this server as healthy and stops the old one), but nothing is served
  // until this server holds the writer lock and has loaded the latest data. See server/leaderLock.ts.
  let ready = false;
  app.use((req, res, next) => {
    if (ready) return next();
    if (req.path.startsWith('/api')) {
      res.set('Retry-After', '3');
      res.status(503).json({ error: 'HourDrop is updating. Please try again in a few seconds.' });
      return;
    }
    res
      .status(200)
      .set('Cache-Control', 'no-store')
      .type('html')
      .send(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3"><title>HourDrop</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0b0a09;color:#f5b81c;font-family:system-ui,sans-serif;text-align:center"><div><h1>HourDrop is updating</h1><p style="color:#d6d3d1">Back in a few seconds…</p></div></body>'
      );
  });

  app.use(express.json({
      limit: '10mb',
      // The Polygon Casinos wallet callback is signed over its exact bytes, so keep them for that one path.
      verify: (req, _res, buf) => {
        if ((req as { url?: string }).url?.includes('/polygon/wallet')) (req as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }));

  // Short, clean download addresses for the Android apps (served by the same handler as /api/app/download/*).
  app.get(['/download/hourdrop.apk', '/download'], (req, _res, next) => { req.url = '/api/app/download/player'; next(); });
  app.get('/download/hourdrop-admin.apk', (req, _res, next) => { req.url = '/api/app/download/admin'; next(); });

  app.use('/api', createApiRouter());

  // Vite is only needed for local development; loading it in production wastes memory.
  const vitePromise = !isProd
    ? import('vite').then(({ createServer }) => createServer({
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        appType: 'spa',
      })).catch((err) => {
        console.error('Vite dev middleware failed to initialize:', err);
        throw err;
      })
    : null;

  if (vitePromise) {
    app.use((req, res, next) => {
      vitePromise
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('error', (err) => {
    console.error('WebSocketServer error:', err);
  });

  const wsAliveMap = new WeakMap<object, boolean>();

  wss.on('connection', (ws, req) => {
    if (!ready) {
      ws.close(1013, 'updating');
      return;
    }
    wsAliveMap.set(ws, true);
    reconcileSchedulersNow();
    const client = registerWsClient(ws);
    const streamPeer = attachStreamPeer((event, data) => {
      if (ws.readyState !== 1) return;
      try {
        ws.send(JSON.stringify({ event, data }));
      } catch {
        // Ignore transient socket close
      }
    });
    const setSocketUser = (uid?: string) => {
      updateWsClientUser(client, uid);
      streamPeer.setUser(uid);
    };

    const cookieToken = extractCookieToken(req.headers.cookie);
    if (cookieToken) {
      void resolveWsTokenUserId(cookieToken).then((uid) => {
        if (uid) setSocketUser(uid);
      });
    }

    ws.on('pong', () => {
      wsAliveMap.set(ws, true);
    });

    ws.on('error', () => {
      unregisterWsClient(client);
      streamPeer.close();
    });

    try {
      if (ws.readyState === 1) {
        ws.send(
          JSON.stringify({
            event: 'init',
            data: {
              onlineCount: getOnlineUserCount(),
              rainConfig: store.rainConfig,
              siteSettings: store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS,
              promoBanners: store.promoBanners,
              depositCurrencies: store.depositCurrencies,
              currentRainRound: store.currentRainRound,
              nextRainAt: store.nextRainAt,
              rainHistory: store.rainHistory.slice(0, 10),
              currentWagerRainRound: store.currentWagerRainRound,
              nextWagerRainAt: store.nextWagerRainAt,
              wagerRainHistory: store.wagerRainHistory.slice(0, 10),
              coinDrops: (store.coinDrops || []).slice(0, 15),
              triviaDrops: (store.triviaDrops || []).slice(0, 15).map(sanitizeTriviaForClient),
              wagerRaces: getWagerRaceSummaries(),
              ludoLobbies: listLudoLobbySummaries(),
              chatMessages: store.chatMessages.slice(-80),
              pinnedChatMessage: getPinnedChatMessage(),
              serverBootId: SERVER_BOOT_ID,
              recentBets: store.bets.slice(0, 40),
              liveStreams: streamHub.list(),
            },
          })
        );
      }
    } catch {
      // Ignore transient socket close during init frame
    }

    ws.on('message', (raw) => {
      wsAliveMap.set(ws, true);
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string; [k: string]: unknown };
        if (msg.type === 'ping') {
          reconcileSchedulersNow();
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ event: 'pong', data: { ts: Date.now() } }));
          }
          return;
        }
        if (msg.type === 'auth') {
          const candidateToken = msg.token || extractCookieToken(req.headers.cookie);
          if (!candidateToken) {
            setSocketUser(undefined);
            return;
          }
          void resolveWsTokenUserId(candidateToken).then((uid) => {
            setSocketUser(uid);
          });
          return;
        }
        if (typeof msg.type === 'string' && msg.type.startsWith('stream:')) {
          streamPeer.handle(msg);
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      unregisterWsClient(client);
      streamPeer.close();
    });
  });

  const wsHeartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (wsAliveMap.get(ws) === false) {
        try {
          ws.terminate();
        } catch {
          // Ignore terminate errors
        }
        continue;
      }
      wsAliveMap.set(ws, false);
      try {
        if (ws.readyState === 1) ws.ping();
      } catch {
        // Ignore ping errors
      }
    }
  }, 25_000);
  wss.on('close', () => clearInterval(wsHeartbeatTimer));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Valence server listening on http://0.0.0.0:${PORT}`);
    void registerTelegramWebhook();
    void registerTelegramAdminWebhook();
  });

  // Hand over cleanly on a new deploy: finish writes, give up the writer lock, then exit.
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] ${signal}: finishing writes`);
    ready = false;
    const hard = setTimeout(() => process.exit(0), 12_000);
    hard.unref?.();
    server.close();
    void (async () => {
      try {
        await persistPlatformStateNow();
        await flushTrackedDbWrites(8000);
      } catch (err) {
        console.error('[shutdown] flush failed', err);
      }
      await releaseLeaderLock();
      process.exit(0);
    })();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  await acquireLeaderLock();
  await ensureDbLoaded();
  await deleteExpiredSessionsDb();
  setInterval(() => {
    void deleteExpiredSessionsDb();
  }, 15 * 60_000);

  await hydratePokerState();
  startRainScheduler();
  startPokerTurnWatchdog();
  startPokerMttWatchdog();
  startFuturesWatchdog();
  startUserCashCodeSweep();
  startOnchainDepositWatcher();
  startHdWalletWorker();
  startChainsWorker();

  await refundUnfinishedChatGames();

  ready = true;
  console.log('[boot] data loaded, serving players');
  console.log(`[ai] zyp brain: ${aiBrainName()}`);
}

bootstrap().catch((err) => {
  console.error('Failed to start Valence server:', err);
  process.exit(1);
});
