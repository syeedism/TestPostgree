/**
 * Plug-and-play Express + PostgreSQL router for HourDrop Live Crypto Futures (max 1000x).
 *
 * Mount in your TestPostgree Express server:
 *   import { Pool } from 'pg';
 *   import { createFuturesRouter } from './server/futuresRoutes.example';
 *   const pool = new Pool({ connectionString: process.env.DATABASE_URL });
 *   app.use('/api/futures', createFuturesRouter(pool, (req) => req.user?.id));
 *
 * Security notes:
 * - Always pass your real authenticated session resolver as `getUserId(req)`.
 * - All SQL queries are parameterized and balance mutations run inside atomic transactions.
 */
import express, { type Request, type Response, type Router } from 'express';
import {
  calcLiquidationPrice,
  calcNotional,
  calcOpenFee,
  calcPositionSize,
  calcSettlement,
  clampLeverage,
  FUTURES_MARKETS,
  shouldLiquidate,
  type FuturesPosition,
  type FuturesSide,
  type FuturesTradeRecord,
} from '../src/utils/futuresMath.ts';

export interface PgQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface PgClientLike {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<PgQueryResult<T>>;
  release(): void;
}

export interface PgPoolLike {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<PgQueryResult<T>>;
  connect(): Promise<PgClientLike>;
}

export type ResolveUserId = (req: Request) => string | null | undefined;

function mapPositionRow(r: Record<string, unknown>): FuturesPosition {
  const market = FUTURES_MARKETS.find((m) => m.id === String(r.market_id)) || FUTURES_MARKETS[0];
  return {
    id: String(r.id),
    marketId: String(r.market_id),
    pairLabel: market.pairLabel,
    base: market.base,
    side: (r.side === 'short' ? 'short' : 'long') as FuturesSide,
    margin: Number(r.margin),
    leverage: Number(r.leverage),
    notional: Number(r.notional),
    size: Number(r.size),
    entryPrice: Number(r.entry_price),
    liquidationPrice: Number(r.liquidation_price),
    openFee: Number(r.open_fee),
    takeProfit: r.take_profit !== null && r.take_profit !== undefined ? Number(r.take_profit) : null,
    stopLoss: r.stop_loss !== null && r.stop_loss !== undefined ? Number(r.stop_loss) : null,
    openedAt: new Date(String(r.opened_at)).getTime(),
    nonce: Number(r.nonce) || 1,
  };
}

function mapTradeRow(r: Record<string, unknown>): FuturesTradeRecord {
  const reason = String(r.reason);
  const safeReason: FuturesTradeRecord['reason'] =
    reason === 'tp' || reason === 'sl' || reason === 'liquidated' ? reason : 'manual';
  return {
    id: String(r.id),
    marketId: String(r.market_id),
    pairLabel: String(r.pair_label),
    base: String(r.base),
    side: (r.side === 'short' ? 'short' : 'long') as FuturesSide,
    margin: Number(r.margin),
    leverage: Number(r.leverage),
    notional: Number(r.notional),
    size: Number(r.size),
    entryPrice: Number(r.entry_price),
    exitPrice: Number(r.exit_price),
    realizedPnl: Number(r.realized_pnl),
    roePercent: Number(r.roe_percent),
    payout: Number(r.payout),
    reason: safeReason,
    closedAt: new Date(String(r.closed_at)).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    nonce: Number(r.nonce) || 1,
  };
}

async function fetchLiveSpotPrice(symbol: string): Promise<number | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(symbol)}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { price?: string };
    const price = Number(data.price);
    return Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

export function createFuturesRouter(pool: PgPoolLike, resolveUserId: ResolveUserId): Router {
  const router = express.Router();

  const requireUser = (req: Request, res: Response): string | null => {
    const uid = resolveUserId(req);
    if (!uid || typeof uid !== 'string' || uid.trim().length === 0) {
      res.status(401).json({ error: 'Authentication required' });
      return null;
    }
    return uid.trim();
  };

  // GET /api/futures/markets
  router.get('/markets', async (_req: Request, res: Response) => {
    try {
      const result = await pool.query(
        'SELECT id, symbol, base, quote, name, pair_label, max_leverage, price_decimals, qty_decimals, taker_fee_rate, enabled FROM futures_markets WHERE enabled = TRUE ORDER BY id'
      );
      res.json({ markets: result.rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load markets' });
    }
  });

  // GET /api/futures/state — wallet, open positions, and recent trade history
  router.get('/state', async (req: Request, res: Response) => {
    const userId = requireUser(req, res);
    if (!userId) return;

    try {
      await pool.query(
        'INSERT INTO futures_wallets (user_id, balance) VALUES ($1, 1000) ON CONFLICT (user_id) DO NOTHING',
        [userId]
      );
      const [walletRes, posRes, histRes] = await Promise.all([
        pool.query('SELECT balance, locked_margin FROM futures_wallets WHERE user_id = $1', [userId]),
        pool.query(
          'SELECT * FROM futures_positions WHERE user_id = $1 ORDER BY opened_at DESC LIMIT 50',
          [userId]
        ),
        pool.query(
          'SELECT * FROM futures_trades WHERE user_id = $1 ORDER BY closed_at DESC LIMIT 50',
          [userId]
        ),
      ]);

      res.json({
        balance: Number(walletRes.rows[0]?.balance ?? 0),
        lockedMargin: Number(walletRes.rows[0]?.locked_margin ?? 0),
        positions: posRes.rows.map(mapPositionRow),
        history: histRes.rows.map(mapTradeRow),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load futures state' });
    }
  });

  // POST /api/futures/open — open a Long/Short leveraged position (1x..1000x)
  router.post('/open', async (req: Request, res: Response) => {
    const userId = requireUser(req, res);
    if (!userId) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const marketId = String(body.marketId || '').toLowerCase();
    const side: FuturesSide | null =
      body.side === 'long' ? 'long' : body.side === 'short' ? 'short' : null;
    const margin = Number(body.margin);
    const leverage = clampLeverage(Number(body.leverage));
    const takeProfit =
      body.takeProfit !== undefined && body.takeProfit !== null && body.takeProfit !== ''
        ? Number(body.takeProfit)
        : null;
    const stopLoss =
      body.stopLoss !== undefined && body.stopLoss !== null && body.stopLoss !== ''
        ? Number(body.stopLoss)
        : null;

    const market = FUTURES_MARKETS.find((m) => m.id === marketId);
    if (!market || !side) {
      res.status(400).json({ error: 'Invalid marketId or side' });
      return;
    }
    if (!Number.isFinite(margin) || margin < 0.5) {
      res.status(400).json({ error: 'Margin must be at least $0.50' });
      return;
    }
    if (takeProfit !== null && (!Number.isFinite(takeProfit) || takeProfit <= 0)) {
      res.status(400).json({ error: 'Invalid takeProfit' });
      return;
    }
    if (stopLoss !== null && (!Number.isFinite(stopLoss) || stopLoss <= 0)) {
      res.status(400).json({ error: 'Invalid stopLoss' });
      return;
    }

    // Prefer authoritative server-side live market price; fall back to client mark only if feed unreachable
    const clientFallback = Number(body.clientPrice);
    const entryPrice =
      (await fetchLiveSpotPrice(market.symbol)) ??
      (Number.isFinite(clientFallback) && clientFallback > 0 ? clientFallback : null);

    if (!entryPrice) {
      res.status(503).json({ error: 'Live market price unavailable' });
      return;
    }

    const notional = calcNotional(margin, leverage);
    const size = calcPositionSize(margin, leverage, entryPrice);
    const openFee = calcOpenFee(margin, leverage);
    const liqPrice = calcLiquidationPrice(side, entryPrice, leverage);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO futures_wallets (user_id, balance) VALUES ($1, 1000) ON CONFLICT (user_id) DO NOTHING',
        [userId]
      );
      const walletRes = await client.query(
        'SELECT balance FROM futures_wallets WHERE user_id = $1 FOR UPDATE',
        [userId]
      );
      const available = Number(walletRes.rows[0]?.balance ?? 0);
      if (available < margin) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: 'Insufficient balance' });
        return;
      }

      await client.query(
        `UPDATE futures_wallets
         SET balance = balance - $2, locked_margin = locked_margin + $2, updated_at = NOW()
         WHERE user_id = $1`,
        [userId, margin]
      );

      const countRes = await client.query(
        'SELECT COUNT(*)::int + 1 AS next_nonce FROM futures_trades WHERE user_id = $1',
        [userId]
      );
      const nonce = Number(countRes.rows[0]?.next_nonce ?? 1);

      const insRes = await client.query(
        `INSERT INTO futures_positions
           (user_id, market_id, side, margin, leverage, notional, size, entry_price, liquidation_price, open_fee, take_profit, stop_loss, nonce)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING *`,
        [
          userId,
          market.id,
          side,
          margin,
          leverage,
          notional,
          size,
          entryPrice,
          liqPrice,
          openFee,
          takeProfit,
          stopLoss,
          nonce,
        ]
      );

      const updatedWallet = await client.query(
        'SELECT balance, locked_margin FROM futures_wallets WHERE user_id = $1',
        [userId]
      );
      await client.query('COMMIT');

      res.status(201).json({
        position: mapPositionRow(insRes.rows[0]),
        balance: Number(updatedWallet.rows[0]?.balance ?? 0),
        lockedMargin: Number(updatedWallet.rows[0]?.locked_margin ?? 0),
      });
    } catch (err) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to open position' });
    } finally {
      client.release();
    }
  });

  // POST /api/futures/close/:positionId — settle position atomically
  router.post('/close/:positionId', async (req: Request, res: Response) => {
    const userId = requireUser(req, res);
    if (!userId) return;

    const positionId = String(req.params.positionId || '').trim();
    const reqReason = String((req.body as Record<string, unknown> | undefined)?.reason || 'manual');
    const requestedReason: FuturesTradeRecord['reason'] =
      reqReason === 'tp' || reqReason === 'sl' || reqReason === 'liquidated' ? reqReason : 'manual';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const posRes = await client.query(
        'SELECT * FROM futures_positions WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [positionId, userId]
      );
      if (posRes.rows.length === 0) {
        await client.query('ROLLBACK');
        res.status(404).json({ error: 'Position not found' });
        return;
      }

      const position = mapPositionRow(posRes.rows[0]);
      const market = FUTURES_MARKETS.find((m) => m.id === position.marketId) || FUTURES_MARKETS[0];
      const clientExit = Number((req.body as Record<string, unknown> | undefined)?.clientPrice);
      const exitPrice =
        (await fetchLiveSpotPrice(market.symbol)) ??
        (Number.isFinite(clientExit) && clientExit > 0 ? clientExit : position.entryPrice);

      const finalReason: FuturesTradeRecord['reason'] = shouldLiquidate(
        position.side,
        exitPrice,
        position.liquidationPrice
      )
        ? 'liquidated'
        : requestedReason;

      const settled = calcSettlement(position, exitPrice, finalReason);

      await client.query('DELETE FROM futures_positions WHERE id = $1', [positionId]);
      await client.query(
        `UPDATE futures_wallets
         SET balance = balance + $2,
             locked_margin = GREATEST(0, locked_margin - $3),
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId, settled.payout, position.margin]
      );

      const tradeRes = await client.query(
        `INSERT INTO futures_trades
           (user_id, position_id, market_id, pair_label, base, side, margin, leverage, notional, size, entry_price, exit_price, realized_pnl, roe_percent, payout, reason, nonce, opened_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING *`,
        [
          userId,
          position.id,
          position.marketId,
          position.pairLabel,
          position.base,
          position.side,
          position.margin,
          position.leverage,
          position.notional,
          position.size,
          position.entryPrice,
          exitPrice,
          settled.realizedPnl,
          settled.roePercent,
          settled.payout,
          finalReason,
          position.nonce,
          new Date(position.openedAt),
        ]
      );

      const updatedWallet = await client.query(
        'SELECT balance, locked_margin FROM futures_wallets WHERE user_id = $1',
        [userId]
      );
      await client.query('COMMIT');

      res.json({
        trade: mapTradeRow(tradeRes.rows[0]),
        balance: Number(updatedWallet.rows[0]?.balance ?? 0),
        lockedMargin: Number(updatedWallet.rows[0]?.locked_margin ?? 0),
      });
    } catch (err) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to close position' });
    } finally {
      client.release();
    }
  });

  return router;
}
