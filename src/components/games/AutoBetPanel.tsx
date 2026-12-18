import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, Play, Square } from 'lucide-react';
import { AutoBetRulesFields } from './AutoBetRulesFields';
import {
  autoBetStopReason,
  DEFAULT_AUTO_BET_RULES,
  nextAutoBetAmount,
  sanitizeAutoBetRules,
  type AutoBetRules,
} from './autoBetRules';
import type { GameSessionStats } from './gameSession';

interface AutoBetPanelProps {
  gameLabel: string;
  balance: number;
  userSignedIn: boolean;
  onRequireAuth: () => void;
  unsupported?: boolean;
  unsupportedReason?: string;
  sessionStats: GameSessionStats;
  completedRounds: number;
}

interface StoredSettings {
  rules: AutoBetRules;
  numberOfBets: number;
}

const STORAGE_KEY = 'hourdrop:auto-bet-simple';
const BETWEEN_ROUNDS_MS = 500;
const ROUND_TIMEOUT_MS = 20_000;

function loadSettings(): StoredSettings {
  const fallback: StoredSettings = { rules: DEFAULT_AUTO_BET_RULES, numberOfBets: 0 };
  if (typeof window === 'undefined') return fallback;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    const bets = Math.floor(Number(parsed.numberOfBets));
    return {
      rules: sanitizeAutoBetRules(parsed.rules),
      numberOfBets: Number.isFinite(bets) && bets > 0 ? bets : 0,
    };
  } catch {
    return fallback;
  }
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const AMOUNT_SELECTOR = '[data-auto-bet-amount="true"]';
const PLAY_SELECTOR = '[data-auto-bet-play="true"]';

function setInputValue(input: HTMLInputElement | null, value: number) {
  if (!input) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value.toFixed(4).replace(/\.?0+$/, '') || '0');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export function AutoBetPanel({
  gameLabel,
  balance,
  userSignedIn,
  onRequireAuth,
  unsupported = false,
  unsupportedReason,
  sessionStats,
  completedRounds,
}: AutoBetPanelProps) {
  const [settings, setSettings] = useState<StoredSettings>(loadSettings);
  const [open, setOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  const [running, setRunning] = useState(false);
  const [betsPlaced, setBetsPlaced] = useState(0);
  const [nextBet, setNextBet] = useState(0);
  const [stopReason, setStopReason] = useState('');

  const runningRef = useRef(false);
  const balanceRef = useRef(balance);
  const statsRef = useRef(sessionStats);
  const completedRoundsRef = useRef(completedRounds);
  const settingsRef = useRef(settings);

  balanceRef.current = balance;
  statsRef.current = sessionStats;
  completedRoundsRef.current = completedRounds;
  settingsRef.current = settings;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be unavailable (private mode); settings just won't persist.
    }
  }, [settings]);

  useEffect(
    () => () => {
      runningRef.current = false;
    },
    []
  );

  // Switching games always ends a running session.
  useEffect(() => {
    runningRef.current = false;
    setRunning(false);
    setBetsPlaced(0);
    setStopReason('');
  }, [gameLabel]);

  const stop = (reason?: string) => {
    runningRef.current = false;
    setRunning(false);
    if (reason) setStopReason(reason);
  };

  const start = async () => {
    if (!userSignedIn) {
      onRequireAuth();
      return;
    }
    if (unsupported || runningRef.current) return;

    const initialInput = document.querySelector<HTMLInputElement>(AMOUNT_SELECTOR);
    const baseBet = Number(initialInput?.value);
    if (!Number.isFinite(baseBet) || baseBet <= 0) {
      setStopReason('Enter a bet amount first');
      return;
    }

    runningRef.current = true;
    setRunning(true);
    setStopReason('');
    setBetsPlaced(0);

    let wager = baseBet;
    let placed = 0;
    const startProfit = statsRef.current.profit;
    setNextBet(wager);

    while (runningRef.current) {
      const { rules, numberOfBets } = settingsRef.current;

      if (numberOfBets > 0 && placed >= numberOfBets) {
        stop(`Done: ${placed} bets completed`);
        break;
      }
      const runProfit = statsRef.current.profit - startProfit;
      const limitReason = autoBetStopReason(rules, runProfit);
      if (limitReason) {
        stop(limitReason);
        break;
      }
      if (balanceRef.current < wager) {
        stop('Stopped: insufficient balance for the next bet');
        break;
      }

      const playButton = document.querySelector<HTMLButtonElement>(PLAY_SELECTOR);
      const betInput = document.querySelector<HTMLInputElement>(AMOUNT_SELECTOR);
      if (!playButton || !betInput) {
        await sleep(250);
        continue;
      }
      if (playButton.disabled) {
        await sleep(220);
        continue;
      }

      setInputValue(betInput, wager);
      await sleep(110);
      if (!runningRef.current) break;

      const beforeRounds = completedRoundsRef.current;
      const beforeBalance = balanceRef.current;
      const beforeProfit = statsRef.current.profit;
      const roundStartedAt = Date.now();
      playButton.click();
      placed += 1;
      setBetsPlaced(placed);

      let outcomeSeen = false;
      while (runningRef.current && Date.now() - roundStartedAt < ROUND_TIMEOUT_MS) {
        if (completedRoundsRef.current > beforeRounds) {
          outcomeSeen = true;
          break;
        }
        const button = document.querySelector<HTMLButtonElement>(PLAY_SELECTOR);
        const balanceChanged = Math.abs(balanceRef.current - beforeBalance) > 0.0000001;
        if (Date.now() - roundStartedAt > 1200 && balanceChanged && button && !button.disabled) {
          outcomeSeen = true;
          break;
        }
        await sleep(140);
      }

      if (!runningRef.current) break;
      if (!outcomeSeen) {
        stop('Stopped: round timed out');
        break;
      }

      const roundProfit = statsRef.current.profit - beforeProfit;
      const latestOutcome = statsRef.current.recentResults[0];
      const won = roundProfit > 0.0000001 || (Math.abs(roundProfit) <= 0.0000001 && latestOutcome === true);
      const lost = roundProfit < -0.0000001 || (!won && latestOutcome === false);

      if (won || lost) {
        wager = nextAutoBetAmount(baseBet, wager, won, rules);
      }
      setNextBet(wager);
      setInputValue(document.querySelector<HTMLInputElement>(AMOUNT_SELECTOR), wager);

      const delayEnd = Date.now() + BETWEEN_ROUNDS_MS;
      while (runningRef.current && Date.now() < delayEnd) {
        await sleep(100);
      }
    }

    runningRef.current = false;
    setRunning(false);
  };

  if (unsupported) {
    return (
      <section
        aria-label="Auto bet"
        className="flex items-start gap-2.5 rounded-2xl border border-stone-200/90 bg-white/95 px-3.5 py-2.5 text-[11px] leading-snug text-stone-500 dark:border-amber-500/[0.16] dark:bg-[#17161A]/95 dark:text-stone-400"
      >
        <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-stone-700 dark:text-stone-200">Auto Bet unavailable.</strong>{' '}
          {unsupportedReason || 'This game needs a decision after every bet.'}
        </span>
      </section>
    );
  }

  const status = running
    ? `${betsPlaced}${settings.numberOfBets > 0 ? `/${settings.numberOfBets}` : ''} bets · next $${nextBet.toFixed(
        nextBet < 1 ? 4 : 2
      )}`
    : stopReason;

  return (
    <section
      aria-label="Auto bet"
      className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white/95 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.45)] dark:border-amber-500/[0.16] dark:bg-[#17161A]/95"
    >
      <div className="flex items-center gap-2.5 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              running
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'border-stone-200 bg-stone-100 text-stone-600 dark:border-white/[0.09] dark:bg-white/[0.05] dark:text-stone-300'
            }`}
          >
            <Bot className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-extrabold tracking-tight text-stone-900 dark:text-white">
              Auto Bet
            </span>
            {status && (
              <span className="block truncate text-[11px] font-mono text-stone-500 dark:text-stone-400">
                {status}
              </span>
            )}
          </span>
          <ChevronDown
            className={`ml-auto h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 dark:text-stone-400 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {running ? (
          <button
            type="button"
            onClick={() => stop('Stopped manually')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white transition-colors hover:bg-rose-500 cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-xs font-bold text-stone-950 transition-all hover:brightness-105 cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current" />
            {userSignedIn ? 'Start' : 'Sign In'}
          </button>
        )}
      </div>

      {open && (
        <div className="space-y-3 border-t border-stone-200/70 px-3.5 py-3.5 dark:border-white/[0.07]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="auto-bet-count"
                className="text-xs font-semibold text-stone-600 dark:text-stone-300"
              >
                Number of bets
              </label>
              <span className="text-[11px] text-stone-500 dark:text-stone-400">0 = unlimited</span>
            </div>
            <input
              id="auto-bet-count"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              disabled={running}
              value={settings.numberOfBets}
              onChange={(e) => {
                const n = Math.floor(Number(e.target.value));
                setSettings((s) => ({ ...s, numberOfBets: Number.isFinite(n) && n > 0 ? n : 0 }));
              }}
              className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm font-mono tabular-nums text-stone-900 focus:border-amber-500 focus:outline-none disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#111113] dark:text-white dark:focus:border-amber-400"
            />
          </div>

          <AutoBetRulesFields
            value={settings.rules}
            disabled={running}
            onChange={(rules) => setSettings((s) => ({ ...s, rules }))}
          />
        </div>
      )}
    </section>
  );
}
