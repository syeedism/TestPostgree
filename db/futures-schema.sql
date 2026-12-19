-- HourDrop Live Crypto Futures Trading — PostgreSQL Schema
-- Aligns cleanly with TestPostgree (PostgreSQL 14+)
-- Supports 1x to 1000x leverage perpetual markets, open positions, wallets, and trade history.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tradable Perpetual Markets
CREATE TABLE IF NOT EXISTS futures_markets (
  id              TEXT PRIMARY KEY,
  symbol          TEXT NOT NULL UNIQUE,
  base            TEXT NOT NULL,
  quote           TEXT NOT NULL DEFAULT 'USDT',
  name            TEXT NOT NULL,
  pair_label      TEXT NOT NULL,
  max_leverage    INTEGER NOT NULL DEFAULT 1000 CHECK (max_leverage BETWEEN 1 AND 1000),
  price_decimals  INTEGER NOT NULL DEFAULT 2 CHECK (price_decimals BETWEEN 0 AND 10),
  qty_decimals    INTEGER NOT NULL DEFAULT 4 CHECK (qty_decimals BETWEEN 0 AND 10),
  taker_fee_rate  NUMERIC(10, 6) NOT NULL DEFAULT 0.000200,
  enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User Futures Collateral Wallets (one row per user)
CREATE TABLE IF NOT EXISTS futures_wallets (
  user_id         TEXT PRIMARY KEY,
  balance         NUMERIC(18, 4) NOT NULL DEFAULT 1000.0000 CHECK (balance >= 0),
  locked_margin   NUMERIC(18, 4) NOT NULL DEFAULT 0.0000 CHECK (locked_margin >= 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Open Leveraged Positions
CREATE TABLE IF NOT EXISTS futures_positions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             TEXT NOT NULL REFERENCES futures_wallets(user_id) ON DELETE CASCADE,
  market_id           TEXT NOT NULL REFERENCES futures_markets(id),
  side                TEXT NOT NULL CHECK (side IN ('long', 'short')),
  margin              NUMERIC(18, 4) NOT NULL CHECK (margin > 0),
  leverage            INTEGER NOT NULL CHECK (leverage BETWEEN 1 AND 1000),
  notional            NUMERIC(22, 4) NOT NULL CHECK (notional > 0),
  size                NUMERIC(24, 10) NOT NULL CHECK (size > 0),
  entry_price         NUMERIC(22, 8) NOT NULL CHECK (entry_price > 0),
  liquidation_price   NUMERIC(22, 8) NOT NULL CHECK (liquidation_price >= 0),
  open_fee            NUMERIC(18, 4) NOT NULL DEFAULT 0,
  take_profit         NUMERIC(22, 8),
  stop_loss           NUMERIC(22, 8),
  nonce               BIGINT NOT NULL DEFAULT 1,
  opened_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_futures_positions_user_id
  ON futures_positions (user_id, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_futures_positions_market_id
  ON futures_positions (market_id);

-- 4. Settled / Closed / Liquidated Trade History (Betslip Ledger)
CREATE TABLE IF NOT EXISTS futures_trades (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         TEXT NOT NULL REFERENCES futures_wallets(user_id) ON DELETE CASCADE,
  position_id     UUID,
  market_id       TEXT NOT NULL REFERENCES futures_markets(id),
  pair_label      TEXT NOT NULL,
  base            TEXT NOT NULL,
  side            TEXT NOT NULL CHECK (side IN ('long', 'short')),
  margin          NUMERIC(18, 4) NOT NULL CHECK (margin > 0),
  leverage        INTEGER NOT NULL CHECK (leverage BETWEEN 1 AND 1000),
  notional        NUMERIC(22, 4) NOT NULL CHECK (notional > 0),
  size            NUMERIC(24, 10) NOT NULL CHECK (size > 0),
  entry_price     NUMERIC(22, 8) NOT NULL CHECK (entry_price > 0),
  exit_price      NUMERIC(22, 8) NOT NULL CHECK (exit_price >= 0),
  realized_pnl    NUMERIC(18, 4) NOT NULL,
  roe_percent     NUMERIC(12, 4) NOT NULL,
  payout          NUMERIC(18, 4) NOT NULL CHECK (payout >= 0),
  reason          TEXT NOT NULL CHECK (reason IN ('manual', 'tp', 'sl', 'liquidated')),
  nonce           BIGINT NOT NULL DEFAULT 1,
  opened_at       TIMESTAMPTZ,
  closed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_futures_trades_user_closed
  ON futures_trades (user_id, closed_at DESC);

-- Seed default 1000x perpetual markets
INSERT INTO futures_markets (id, symbol, base, quote, name, pair_label, max_leverage, price_decimals, qty_decimals)
VALUES
  ('btc',  'BTCUSDT',  'BTC',  'USDT', 'Bitcoin',  'BTC/USDT',  1000, 2, 5),
  ('eth',  'ETHUSDT',  'ETH',  'USDT', 'Ethereum', 'ETH/USDT',  1000, 2, 4),
  ('sol',  'SOLUSDT',  'SOL',  'USDT', 'Solana',   'SOL/USDT',  1000, 2, 3),
  ('bnb',  'BNBUSDT',  'BNB',  'USDT', 'BNB',      'BNB/USDT',  1000, 2, 3),
  ('doge', 'DOGEUSDT', 'DOGE', 'USDT', 'Dogecoin', 'DOGE/USDT', 1000, 5, 0),
  ('xrp',  'XRPUSDT',  'XRP',  'USDT', 'XRP',      'XRP/USDT',  1000, 4, 1)
ON CONFLICT (id) DO NOTHING;
