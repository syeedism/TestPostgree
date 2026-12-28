# Ox Originals (floating game window)

The 31 Ox Originals games, from the Ox Originals app (exported Dec 29, 2026), opened in the floating window on hourdrop.online.

- `ox.html` + `src/ox/main.tsx`: the game window page, loaded in an iframe by `src/components/OxGameWindow.tsx`.
- `src/ox/server/gameEngine.ts`: the Ox game maths, unchanged. `server/oxOriginals.ts` runs it against the player's
  HourDrop USDT Main Wallet, seeds and bet records (game `originals_ox`); `server/oxSessions.ts` keeps open rounds
  (table `ox_game_sessions`, listed in tablesFilter).
- No Gemini key, sign-in, deposit or withdrawal of its own: the player uses their HourDrop account.
