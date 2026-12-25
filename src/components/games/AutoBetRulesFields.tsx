import { Info, RotateCcw } from 'lucide-react';
import type { AutoBetAdjustMode, AutoBetRules } from './autoBetRules';

interface AutoBetRulesFieldsProps {
  value: AutoBetRules;
  onChange: (next: AutoBetRules) => void;
  disabled?: boolean;
  /** Use fixed dark colours for games whose panels are always dark. */
  forceDark?: boolean;
  showNote?: boolean;
}

interface Palette {
  label: string;
  muted: string;
  field: string;
  fieldText: string;
  segWrap: string;
  segOn: string;
  segOff: string;
}

const THEMED: Palette = {
  label: 'text-stone-600 dark:text-stone-300',
  muted: 'text-stone-500 dark:text-stone-400',
  field:
    'bg-stone-50 border-stone-300 focus-within:border-amber-500 dark:bg-night-950 dark:border-white/[0.1] dark:focus-within:border-amber-400',
  fieldText: 'text-stone-900 dark:text-white',
  segWrap: 'bg-stone-100 border-stone-200 dark:bg-night-950 dark:border-white/[0.08]',
  segOn: 'bg-white text-stone-900 shadow-xs dark:bg-[#2B2F36] dark:text-white',
  segOff: 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200',
};

const DARK: Palette = {
  label: 'text-stone-300',
  muted: 'text-stone-400',
  field: 'bg-night-925 border-[#252836] focus-within:border-amber-400',
  fieldText: 'text-white',
  segWrap: 'bg-night-925 border-[#252836]',
  segOn: 'bg-[#2B2F36] text-white',
  segOff: 'text-stone-400 hover:text-stone-200',
};

function toNumber(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function AutoBetRulesFields({
  value,
  onChange,
  disabled = false,
  forceDark = false,
  showNote = true,
}: AutoBetRulesFieldsProps) {
  const p = forceDark ? DARK : THEMED;
  const patch = (partial: Partial<AutoBetRules>) => onChange({ ...value, ...partial });

  const adjustRow = (
    label: string,
    mode: AutoBetAdjustMode,
    pct: number,
    setMode: (m: AutoBetAdjustMode) => void,
    setPct: (n: number) => void,
    resetRow: () => void
  ) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className={`text-xs font-semibold ${p.label}`}>{label}</span>
        <button
          type="button"
          disabled={disabled || (mode === 'reset' && pct === 0)}
          onClick={resetRow}
          aria-label={`Reset ${label} settings`}
          title={`Reset ${label} to default`}
          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-default cursor-pointer ${p.muted} hover:text-amber-500`}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <div className={`grid grid-cols-2 gap-1 rounded-xl border p-1 ${p.segWrap}`} role="group" aria-label={label}>
          {(
            [
              ['reset', 'Reset'],
              ['increase', 'Increase by'],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={`rounded-lg px-1.5 py-2 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer ${
                mode === id ? p.segOn : p.segOff
              }`}
            >
              {text}
            </button>
          ))}
        </div>
        <label
          className={`flex items-center gap-2 rounded-xl border px-3 transition-colors ${p.field} ${
            mode === 'reset' ? 'opacity-50' : ''
          }`}
        >
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={1000}
            step="any"
            disabled={disabled || mode === 'reset'}
            value={pct}
            onChange={(e) => setPct(Math.min(1000, toNumber(e.target.value)))}
            aria-label={`${label} increase percent`}
            className={`w-full min-w-0 bg-transparent py-2.5 text-sm font-mono tabular-nums focus:outline-none ${p.fieldText}`}
          />
          <span className={`text-sm font-bold ${p.muted}`}>%</span>
        </label>
      </div>
    </div>
  );

  const stopRow = (label: string, amount: number, setAmount: (n: number) => void) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className={`text-xs font-semibold ${p.label}`}>{label}</span>
        <span className={`text-[11px] font-mono tabular-nums ${p.muted}`}>≈ ${amount.toFixed(2)}</span>
      </div>
      <label className={`flex items-center gap-2 rounded-xl border px-3 transition-colors ${p.field}`}>
        <span
          aria-hidden="true"
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-black text-white"
        >
          $
        </span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          disabled={disabled}
          value={amount}
          onChange={(e) => setAmount(toNumber(e.target.value))}
          aria-label={label}
          className={`w-full min-w-0 bg-transparent py-2.5 text-sm font-mono tabular-nums focus:outline-none disabled:opacity-60 ${p.fieldText}`}
        />
      </label>
    </div>
  );

  return (
    <div className="space-y-3">
      {adjustRow(
        'On win',
        value.onWinMode,
        value.onWinPct,
        (onWinMode) => patch({ onWinMode }),
        (onWinPct) => patch({ onWinPct }),
        () => patch({ onWinMode: 'reset', onWinPct: 0 })
      )}
      {adjustRow(
        'On loss',
        value.onLossMode,
        value.onLossPct,
        (onLossMode) => patch({ onLossMode }),
        (onLossPct) => patch({ onLossPct }),
        () => patch({ onLossMode: 'reset', onLossPct: 0 })
      )}
      {stopRow('Stop on win', value.stopOnWin, (stopOnWin) => patch({ stopOnWin }))}
      {stopRow('Stop on loss', value.stopOnLoss, (stopOnLoss) => patch({ stopOnLoss }))}
      {showNote && (
        <p className={`flex items-start gap-2 text-[11px] leading-snug ${p.muted}`}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Auto Bet is optional and should be used responsibly, in line with your limits.</span>
        </p>
      )}
    </div>
  );
}
