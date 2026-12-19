# Live Crypto Futures Trading Patch (PostgreSQL / TestPostgree)

Plug-and-play standalone Git patch adding the complete **Live Crypto Futures Trading** module (max **1000x leverage**, **15s / 1m / 5m / 15m / 1h** live candles, Entry/Liq/TP/SL overlays, automatic liquidation) aligned to your **PostgreSQL** repository (`https://github.com/syeedism/TestPostgree`).

## 1. Apply the Patch

```bash
# Preview first without modifying files
git apply --check patches/futures-trading.patch

# Apply cleanly
git apply patches/futures-trading.patch
```

To remove it anytime:

```bash
git apply -R patches/futures-trading.patch
```

## 2. Run the PostgreSQL Schema Migration

```bash
psql "$DATABASE_URL" -f db/futures-schema.sql
```

Creates 4 tables with strict `CHECK` constraints (`1..1000x` leverage, `long`/`short`, non-negative balances):
- `futures_markets` (pre-seeded with `BTC`, `ETH`, `SOL`, `BNB`, `DOGE`, `XRP`)
- `futures_wallets`
- `futures_positions`
- `futures_trades`

## 3. Mount the Express + `pg` API Router

In your Express server (`server.ts` / `index.ts`):

```ts
import { Pool } from 'pg';
import { createFuturesRouter } from './server/futuresRoutes.example';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

app.use(
  '/api/futures',
  createFuturesRouter(pool, (req) => req.user?.id ?? null)
);
```

All queries are parameterized and run inside atomic PostgreSQL transactions (`BEGIN` / `FOR UPDATE` / `COMMIT`).

## 4. Render the Standalone UI Component

`FuturesTradingPostgres` has **zero Firebase dependencies**. If `/api/futures/state` is reachable it syncs live with PostgreSQL; otherwise it runs cleanly in browser local storage so you can plug and play immediately:

```tsx
import { FuturesTradingPostgres } from './plugins/futures/FuturesTradingPostgres';

export function FuturesPage() {
  return <FuturesTradingPostgres apiBaseUrl="/api/futures" />;
}
```

## Included Files

- `src/utils/futuresMath.ts` — Pure 1x–1000x leverage, liquidation, PnL, ROE, TP/SL, and `15s` candle math
- `src/utils/futuresMath.test.ts` — Unit tests covering math, 1000x liquidation, and `15s` boundaries
- `src/hooks/useLiveCryptoFeed.ts` — Binance REST/WS live feed (`1s`→`15s` rollup) with automatic fallback
- `src/components/FuturesChart.tsx` — High-DPI candlestick & line chart with Entry/Liq/TP/SL overlays
- `src/plugins/futures/FuturesTradingPostgres.tsx` — Zero-Firebase standalone UI aligned to `/api/futures/*`
- `db/futures-schema.sql` — PostgreSQL DDL migration + seeded markets
- `server/futuresRoutes.example.ts` — Transactional Express + `pg` router
- `patches/FUTURES_README.md` — This setup guide

## Requirements

- `react`, `react-dom`, `lucide-react` (frontend)
- `express`, `pg` (backend when mounting the router)
- Tailwind CSS v4 (or v3 utility classes)
