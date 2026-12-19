# Futures trading (platform-aligned)

The original standalone patch (free $1,000 wallet, raw `pg` router, client-supplied prices) was replaced by a platform-native module:

- Margin + open fee are taken from the player's **Main Wallet** (USDT); payouts go back to it. Transactions are recorded as `bet` / `payout`.
- Prices are fetched **server-side** (Binance, Coinbase fallback). Clients never send prices.
- `server/futuresEngine.ts` runs a 2s watchdog that liquidates and fills TP/SL even when the player is offline.
- Admin controls (Admin → Site settings): enable toggle (default **off**), max leverage, max margin per position, open fee %.
- Positions persist in the `futures_positions` table (created automatically by `ensureSchema`; local-file fallback like other entities).
- API: `GET /api/futures/state`, `POST /api/futures/open`, `POST /api/futures/close/:id`, `POST /api/futures/tpsl/:id`.
