/**
 * HourDrop's own sportsbook: the parts that touch no money and no database, so they can be tested on their own.
 *
 * - Turns an odds feed (The Odds API, or the built-in sample feed) into HourDrop events with one price per outcome.
 * - Adds HourDrop's margin to the feed's prices.
 * - Decides whether a bet won, lost or is void from the final score.
 *
 * Only two simple markets: the match result (home / draw / away) and total points over / under one line.
 */

export type SbMarketKey = 'h2h' | 'totals';
export type SbOutcomeKey = 'home' | 'draw' | 'away' | 'over' | 'under';

export interface SbOutcome {
  key: SbOutcomeKey;
  name: string;
  price: number;
}

export interface SbMarket {
  key: SbMarketKey;
  /** The totals line, e.g. 2.5 goals. Not set on the match result. */
  line?: number;
  outcomes: SbOutcome[];
}

export interface SbEvent {
  id: string;
  sportKey: string;
  /** soccer, basketball, cricket, tennis ... */
  group: string;
  league: string;
  home: string;
  away: string;
  commenceTime: number;
  markets: SbMarket[];
  /** Started and not finished. */
  live: boolean;
  completed: boolean;
  homeScore: number | null;
  awayScore: number | null;
  updatedAt: number;
}

export interface SbResult {
  eventId: string;
  completed: boolean;
  homeScore: number | null;
  awayScore: number | null;
}

export type SbBetResult = 'won' | 'lost' | 'void';

export const SPORT_GROUPS: Record<string, string> = {
  soccer: 'Football',
  basketball: 'Basketball',
  cricket: 'Cricket',
  tennis: 'Tennis',
  icehockey: 'Ice hockey',
  americanfootball: 'American football',
  baseball: 'Baseball',
  mma: 'MMA',
  boxing: 'Boxing',
  rugbyunion: 'Rugby',
  rugbyleague: 'Rugby league',
  aussierules: 'Aussie rules',
};

export const groupOf = (sportKey: string): string => sportKey.split('_')[0] || 'other';
export const groupLabel = (group: string): string => SPORT_GROUPS[group] ?? group.charAt(0).toUpperCase() + group.slice(1);

/** Sports whose match result can end in a draw. */
export const hasDraw = (group: string): boolean => group === 'soccer' || group === 'cricket' || group === 'rugbyunion' || group === 'rugbyleague';

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Adds the house margin: the fair chances behind the feed's prices are scaled so that they add up to 1 + margin.
 * A 5% margin turns an even 2.00 / 2.00 into 1.90 / 1.90. Prices never go below 1.01.
 */
export function applyMargin(prices: number[], marginPct: number): number[] {
  const valid = prices.every((p) => Number.isFinite(p) && p > 1);
  if (!valid || prices.length < 2) return prices.map(() => 0);
  const implied = prices.map((p) => 1 / p);
  const sum = implied.reduce((s, x) => s + x, 0);
  const target = 1 + Math.min(30, Math.max(0, marginPct)) / 100;
  return implied.map((x) => Math.max(1.01, round2(1 / ((x / sum) * target))));
}

/** Margin on every market of an event. Returns a copy. */
export function priceEvent(ev: SbEvent, marginPct: number): SbEvent {
  return {
    ...ev,
    markets: ev.markets.map((m) => {
      const priced = applyMargin(
        m.outcomes.map((o) => o.price),
        marginPct
      );
      return { ...m, outcomes: m.outcomes.map((o, i) => ({ ...o, price: priced[i] })) };
    }),
  };
}

/** The bet's result from the final score. A total that lands exactly on the line is void (stake back). */
export function settleSelection(
  market: SbMarketKey,
  outcome: SbOutcomeKey,
  line: number | null | undefined,
  homeScore: number,
  awayScore: number
): SbBetResult {
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return 'void';
  if (market === 'h2h') {
    const winner: SbOutcomeKey = homeScore > awayScore ? 'home' : homeScore < awayScore ? 'away' : 'draw';
    return outcome === winner ? 'won' : 'lost';
  }
  const total = homeScore + awayScore;
  const l = Number(line);
  if (!Number.isFinite(l)) return 'void';
  if (Math.abs(total - l) < 1e-9) return 'void';
  const over = total > l;
  if (outcome === 'over') return over ? 'won' : 'lost';
  if (outcome === 'under') return over ? 'lost' : 'won';
  return 'void';
}

// --- The Odds API (the-odds-api.com v4) ------------------------------------------------------------

interface OaOutcome {
  name?: string;
  price?: number;
  point?: number;
}
interface OaMarket {
  key?: string;
  outcomes?: OaOutcome[];
}
interface OaEvent {
  id?: string;
  sport_key?: string;
  sport_title?: string;
  commence_time?: string;
  home_team?: string;
  away_team?: string;
  completed?: boolean;
  scores?: Array<{ name?: string; score?: string }> | null;
  bookmakers?: Array<{ markets?: OaMarket[] }>;
}

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** One event from The Odds API's /odds answer, with every bookmaker's prices averaged into one price per outcome. */
export function fromOddsApiEvent(raw: unknown, now = Date.now()): SbEvent | null {
  const e = (raw ?? {}) as OaEvent;
  if (!e.id || !e.sport_key || !e.home_team || !e.away_team || !e.commence_time) return null;
  const commence = Date.parse(e.commence_time);
  if (!Number.isFinite(commence)) return null;
  const group = groupOf(e.sport_key);
  const books = Array.isArray(e.bookmakers) ? e.bookmakers : [];
  const all = (key: string) => books.flatMap((b) => (b.markets ?? []).filter((m) => m.key === key));

  const markets: SbMarket[] = [];
  const h2h = all('h2h');
  if (h2h.length) {
    const pick = (name: string) =>
      h2h.flatMap((m) => (m.outcomes ?? []).filter((o) => o.name === name).map((o) => Number(o.price))).filter((p) => p > 1);
    const home = pick(e.home_team);
    const away = pick(e.away_team);
    const draw = pick('Draw');
    if (home.length && away.length) {
      const outcomes: SbOutcome[] = [{ key: 'home', name: e.home_team, price: round2(avg(home)) }];
      if (draw.length) outcomes.push({ key: 'draw', name: 'Draw', price: round2(avg(draw)) });
      outcomes.push({ key: 'away', name: e.away_team, price: round2(avg(away)) });
      markets.push({ key: 'h2h', outcomes });
    }
  }
  const totals = all('totals');
  if (totals.length) {
    // Bookmakers can use different lines: keep the one most of them offer.
    const counts = new Map<number, number>();
    for (const m of totals) for (const o of m.outcomes ?? []) if (Number.isFinite(o.point)) counts.set(Number(o.point), (counts.get(Number(o.point)) ?? 0) + 1);
    const line = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (line !== undefined) {
      const pick = (name: string) =>
        totals
          .flatMap((m) => (m.outcomes ?? []).filter((o) => o.name === name && Number(o.point) === line).map((o) => Number(o.price)))
          .filter((p) => p > 1);
      const over = pick('Over');
      const under = pick('Under');
      if (over.length && under.length) {
        markets.push({
          key: 'totals',
          line,
          outcomes: [
            { key: 'over', name: `Over ${line}`, price: round2(avg(over)) },
            { key: 'under', name: `Under ${line}`, price: round2(avg(under)) },
          ],
        });
      }
    }
  }
  return {
    id: e.id,
    sportKey: e.sport_key,
    group,
    league: e.sport_title || groupLabel(group),
    home: e.home_team,
    away: e.away_team,
    commenceTime: commence,
    markets,
    live: commence <= now,
    completed: false,
    homeScore: null,
    awayScore: null,
    updatedAt: now,
  };
}

/** One game from The Odds API's /scores answer. */
export function fromOddsApiScore(raw: unknown): (SbResult & { live: boolean }) | null {
  const e = (raw ?? {}) as OaEvent;
  if (!e.id || !e.home_team || !e.away_team) return null;
  const score = (team: string) => {
    const s = (e.scores ?? [])?.find((x) => x.name === team)?.score;
    // Cricket scores come as "187/6": the runs are the number before the slash.
    const n = s === undefined || s === null ? NaN : Number(String(s).split('/')[0]);
    return Number.isFinite(n) ? n : null;
  };
  const commence = Date.parse(e.commence_time ?? '');
  return {
    eventId: e.id,
    completed: Boolean(e.completed),
    homeScore: score(e.home_team),
    awayScore: score(e.away_team),
    live: !e.completed && Number.isFinite(commence) && commence <= Date.now() && Array.isArray(e.scores),
  };
}

// --- The sample feed ---------------------------------------------------------------------------------
// Used until an odds feed key is set, so the sportsbook can be tried with practice credits. Made-up teams,
// made-up odds, made-up results: it can never be used for real-money bets.

export const SAMPLE_SPORTS: Array<{ key: string; league: string; teams: string[]; minutes: number; goals: [number, number] }> = [
  {
    key: 'soccer_sample_premier',
    league: 'Sample Premier League',
    teams: ['Northbridge FC', 'Harbor City', 'Redmoor United', 'Ashvale Rovers', 'Kingsport Athletic', 'Old Mill Town', 'Ferncliff', 'Stonegate Albion'],
    minutes: 110,
    goals: [0, 3],
  },
  {
    key: 'basketball_sample_league',
    league: 'Sample Basketball League',
    teams: ['Desert Hawks', 'Bay Comets', 'Iron Valley', 'Lakeside Owls', 'Summit Kings', 'Coastline Rays'],
    minutes: 150,
    goals: [88, 124],
  },
  {
    key: 'cricket_sample_t20',
    league: 'Sample T20 Cup',
    teams: ['Coastal Tigers', 'Riverside Royals', 'Highland Strikers', 'Delta Warriors', 'Sunset Chargers', 'Monsoon Kings'],
    minutes: 220,
    goals: [135, 205],
  },
  {
    key: 'tennis_sample_open',
    league: 'Sample Open',
    teams: ['A. Moreno', 'L. Varga', 'K. Osei', 'R. Lindqvist', 'T. Haddad', 'M. Novak'],
    minutes: 140,
    goals: [0, 3],
  },
];

export const isSampleSport = (key: string) => SAMPLE_SPORTS.some((s) => s.key === key);
export const isSampleEvent = (id: string) => id.startsWith('sample_');

/** A number from 0 to 1 that is always the same for the same text. */
export function seeded(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const SLOT_MS = 3 * 60 * 60_000;

/** Final (or, while it is on, running) score of a sample event. */
function sampleScore(id: string, sport: (typeof SAMPLE_SPORTS)[number], strengthHome: number, progress: number) {
  const [lo, hi] = sport.goals;
  const p = Math.max(0, Math.min(1, progress));
  const base = (k: string, edge: number) => lo + Math.floor(seeded(`${id}:${k}`) * (hi - lo + 1) * (0.75 + edge * 0.5));
  let h = base('h', strengthHome);
  let a = base('a', 1 - strengthHome);
  if (sport.key.startsWith('tennis')) {
    // Sets: best of three, someone wins two.
    const homeWins = seeded(`${id}:w`) < strengthHome;
    const loser = seeded(`${id}:l`) < 0.5 ? 0 : 1;
    h = homeWins ? 2 : loser;
    a = homeWins ? loser : 2;
  }
  return { home: Math.floor(h * p), away: Math.floor(a * p) };
}

/** The sample feed's events around `now`: some finished, a few live, the rest in the next two days. */
export function sampleEvents(now = Date.now()): SbEvent[] {
  const out: SbEvent[] = [];
  const first = Math.floor(now / SLOT_MS) - 2;
  for (let slot = first; slot < first + 18; slot++) {
    SAMPLE_SPORTS.forEach((sport, si) => {
      const n = sport.teams.length;
      const r = seeded(`${sport.key}:${slot}`);
      const h = Math.floor(r * n);
      const a = (h + 1 + Math.floor(seeded(`${sport.key}:${slot}:b`) * (n - 1))) % n;
      const commence = slot * SLOT_MS + si * 25 * 60_000;
      const id = `sample_${sport.key}_${slot}`;
      const strength = 0.3 + seeded(`${id}:s`) * 0.4;
      const group = groupOf(sport.key);
      const end = commence + sport.minutes * 60_000;
      const completed = now >= end;
      const live = now >= commence && !completed;
      const score = live || completed ? sampleScore(id, sport, strength, completed ? 1 : (now - commence) / (end - commence)) : null;

      const markets: SbMarket[] = [];
      const draw = hasDraw(group) && !sport.key.startsWith('cricket') ? 0.27 : 0;
      const pHome = (1 - draw) * strength + (1 - draw) * 0.15;
      const pAway = 1 - draw - pHome;
      const fair = (p: number) => round2(1 / Math.max(0.05, p));
      const h2h: SbOutcome[] = [{ key: 'home', name: sport.teams[h], price: fair(pHome) }];
      if (draw) h2h.push({ key: 'draw', name: 'Draw', price: fair(draw) });
      h2h.push({ key: 'away', name: sport.teams[a], price: fair(pAway) });
      markets.push({ key: 'h2h', outcomes: h2h });
      if (!sport.key.startsWith('tennis')) {
        const [lo, hi] = sport.goals;
        // Each side scores about (lo + hi) / 2, so the pair scores about lo + hi.
        const line = group === 'soccer' ? 2.5 : lo + hi + 0.5;
        markets.push({
          key: 'totals',
          line,
          outcomes: [
            { key: 'over', name: `Over ${line}`, price: 1.9 },
            { key: 'under', name: `Under ${line}`, price: 1.9 },
          ],
        });
      }
      out.push({
        id,
        sportKey: sport.key,
        group,
        league: sport.league,
        home: sport.teams[h],
        away: sport.teams[a],
        commenceTime: commence,
        markets,
        live,
        completed,
        homeScore: score ? score.home : null,
        awayScore: score ? score.away : null,
        updatedAt: now,
      });
    });
  }
  return out.sort((x, y) => x.commenceTime - y.commenceTime);
}

/** Result of one sample event, or null when it has not finished. */
export function sampleResult(id: string, now = Date.now()): SbResult | null {
  const ev = sampleEvents(now).find((e) => e.id === id);
  if (ev) return { eventId: id, completed: ev.completed, homeScore: ev.homeScore, awayScore: ev.awayScore };
  // Older than the window: it has finished, so work its score out from its id.
  const m = /^sample_(.+)_(-?\d+)$/.exec(id);
  if (!m) return null;
  const sport = SAMPLE_SPORTS.find((s) => s.key === m[1]);
  if (!sport) return null;
  const si = SAMPLE_SPORTS.indexOf(sport);
  const commence = Number(m[2]) * SLOT_MS + si * 25 * 60_000;
  if (now < commence + sport.minutes * 60_000) return null;
  const strength = 0.3 + seeded(`${id}:s`) * 0.4;
  const s = sampleScore(id, sport, strength, 1);
  return { eventId: id, completed: true, homeScore: s.home, awayScore: s.away };
}

// --- Bet checks ---------------------------------------------------------------------------------------

export interface SbLimits {
  minStakeUsd: number;
  maxStakeUsd: number;
  maxPayoutUsd: number;
}

/** Null when the stake fits the limits; otherwise why it does not. */
export function stakeProblem(stake: number, price: number, limits: SbLimits): string | null {
  if (!Number.isFinite(stake) || stake <= 0) return 'Enter a stake.';
  if (stake + 1e-9 < limits.minStakeUsd) return `The smallest stake is $${limits.minStakeUsd.toFixed(2)}.`;
  if (stake - 1e-9 > limits.maxStakeUsd) return `The biggest stake is $${limits.maxStakeUsd.toFixed(2)}.`;
  if (stake * price - 1e-9 > limits.maxPayoutUsd)
    return `The biggest payout is $${limits.maxPayoutUsd.toFixed(2)}, so the most you can stake at ${price.toFixed(2)} is $${(Math.floor((limits.maxPayoutUsd / price) * 100) / 100).toFixed(2)}.`;
  return null;
}
