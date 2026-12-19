import { useRef, useState } from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ApiError, apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import { NEW_ORIGINAL_LABELS, type NewOriginalId } from '../../../data/originalsGames';
import {
  getOriginalFields, originalPaytable, ORIGINAL_ROUNDS,
  type OriginalOptions, type OriginalOutcome, type OriginalMark,
} from '../../../utils/originalsRounds';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { BetControls } from '../BetControls';
import './originalRound.css';

interface Props {
  game: NewOriginalId;
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge: number;
  paused: boolean;
  walletType: WalletType;
  onWalletTypeChange: (wallet: WalletType) => void;
  onUserUpdate: (user: ClientUser) => void;
  onBetCompleted: (bet: BetRecord) => void;
  onRequireAuth: () => void;
  onProof?: (bet: BetRecord | null) => void;
}

const money = (value: number) => value.toFixed(4);
const multiplier = (value: number) => `${Number(value.toFixed(4))}×`;
const point = (radius: number, angle: number) => [
  100 + radius * Math.sin(angle), 100 - radius * Math.cos(angle),
];

function Plinko({ rows, path, reduced }: { rows: number; path?: number[]; reduced: boolean }) {
  const xs = [160];
  const ys = [12];
  let x = 160;
  path?.forEach((step, i) => {
    x += (step === 1 ? 1 : -1) * (140 / rows);
    xs.push(x);
    ys.push(27 + (i + 1) * 174 / rows);
  });
  const finalX = xs[xs.length - 1];
  const finalY = ys[ys.length - 1];
  return (
    <svg viewBox="0 0 320 220" className="original-plinko" aria-hidden="true">
      {Array.from({ length: rows }, (_, row) => Array.from({ length: row + 2 }, (_, col) => (
        <circle key={`${row}:${col}`} cx={160 + (col * 2 - row - 1) * 140 / rows} cy={27 + row * 174 / rows} r={2.75} fill="#668092" />
      )))}
      {path && <polyline points={xs.map((value, i) => `${value},${ys[i]}`).join(' ')} fill="none" stroke="#72f5cb" strokeOpacity=".35" strokeWidth="1.5" />}
      <motion.circle r={5} fill="#9fffe0"
        initial={false}
        animate={{ cx: path && !reduced ? xs : finalX, cy: path && !reduced ? ys : finalY }}
        transition={{ duration: reduced ? 0 : .06 * rows, ease: 'linear' }}
      />
    </svg>
  );
}

function Wheel({ values, index, reduced }: { values: (number | string)[]; index?: number; reduced: boolean }) {
  const step = 2 * Math.PI / values.length;
  const stop = index === undefined ? 0 : 1080 - (index + .5) * 360 / values.length;
  return (
    <svg viewBox="0 0 200 200" className="original-wheel" aria-hidden="true">
      <motion.g style={{ transformOrigin: '100px 100px' }} initial={{ rotate: 0 }} animate={{ rotate: stop }}
        transition={{ duration: reduced ? 0 : 1, ease: [.11, .7, .28, 1] }}>
        {values.map((value, i) => {
          const a = point(85, i * step);
          const b = point(85, (i + 1) * step);
          const label = point(67, (i + .5) * step);
          const fill = index === i ? '#138e76' : i % 2 ? '#20526e' : '#254254';
          return <g key={i}>
            <path d={`M100 100 L${a.join(' ')} A85 85 0 0 1 ${b.join(' ')} Z`} fill={fill} stroke="#101d2b" />
            <text x={label[0]} y={label[1]} textAnchor="middle" dominantBaseline="middle"
              fill="#f2fbfc" fontSize={values.length > 12 ? 7 : 10}>{typeof value === 'number' ? `${Number(value.toFixed(1))}×` : value}</text>
          </g>;
        })}
        <circle cx="100" cy="100" r="15" fill="#132337" stroke="#76eecb" strokeWidth="2" />
      </motion.g>
      <path d="M94 7 L106 7 L100 24 Z" fill="#a3ffe1" />
    </svg>
  );
}

function Dartboard({ path, reduced }: { path?: number[]; reduced: boolean }) {
  const [distance, angle, ...radii] = path ?? [0, 0, 10, 28, 58, 100];
  const landing = point(Math.sqrt(distance) * .82, angle * Math.PI / 180);
  return (
    <svg viewBox="0 0 200 200" className="original-wheel" aria-hidden="true">
      {[...radii].reverse().map((r, i) => (
        <circle key={r} cx="100" cy="100" r={.82 * r} fill={['#204257', '#2f6580', '#157861', '#39aa8d'][i]} stroke="#132a37" strokeWidth="2" />
      ))}
      {path && <motion.circle cx={landing[0]} cy={landing[1]} r="6" fill="#e1fff6" style={{ transformOrigin: `${landing[0]}px ${landing[1]}px` }}
        initial={reduced ? false : { scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} />}
    </svg>
  );
}

const MARBLE_COLORS: Record<string, string> = {
  amber: '#f8c75a', crimson: '#fb7e91', orange: '#faa16f', obsidian: '#8f8fc0', ivory: '#f4e7ce',
};

function MarbleRace({ marks, selected, reduced }: { marks?: OriginalMark[]; selected: string; reduced: boolean }) {
  return (
    <div className="original-race">
      {Object.entries(MARBLE_COLORS).map(([name, color]) => {
        const finish = marks?.findIndex((mark) => mark.label === name) ?? -1;
        return <div className="original-lane" key={name} data-selected={selected === name}>
          <span>{name}</span>
          <div className="original-lane-track">
            <motion.i style={{ backgroundColor: color }}
              initial={{ left: '0%' }} animate={{ left: finish >= 0 ? 'calc(100% - .75rem)' : '0%' }}
              transition={{ duration: reduced || finish < 0 ? 0 : .6 + finish * .19, ease: 'easeInOut' }} />
          </div>
          <b aria-label={finish >= 0 ? `Place ${finish + 1}` : undefined}>{finish < 0 ? '–' : finish + 1}</b>
        </div>;
      })}
    </div>
  );
}

function Marks({ marks, mode, reduced }: { marks: OriginalMark[]; mode: string; reduced: boolean }) {
  return (
    <div className={`original-marks original-marks-${mode}`}>
      {marks.map((mark, i) => (
        <motion.span key={i} className="original-mark" data-state={mark.state}
          initial={reduced ? false : mode === 'cards' ? { rotateY: 85, opacity: 0 } : { y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1, rotateY: 0 }}
          transition={{ delay: reduced ? 0 : Math.min(.7, i * .055), duration: reduced ? 0 : .25 }}
        >
          {mode === 'track' && marks.length > 1 && <small>{i + 1}</small>}
          {mark.label}
        </motion.span>
      ))}
    </div>
  );
}

export function OriginalRoundGame({
  game, user, rates, houseEdge, paused, walletType, onWalletTypeChange,
  onUserUpdate, onBetCompleted, onRequireAuth, onProof,
}: Props) {
  const spec = ORIGINAL_ROUNDS[game];
  const [options, setOptions] = useState<OriginalOptions>(() =>
    Object.fromEntries(spec.fields.map(({key, initial}) => [key, initial])));
  const [amount, setAmount] = useState('1.0000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<{ bet: BetRecord; outcome: OriginalOutcome } | null>(null);
  const pending = useRef(false);
  const reduced = Boolean(useReducedMotion());
  const fields = getOriginalFields(game, options);
  const tileField = fields.find((field) => field.key === 'tile');
  const isImpossibleHilo = game === 'hilo' && ((options.rank === 'A' && options.call === 'lower') || (options.rank === 'K' && options.call === 'higher'));
  const table = isImpossibleHilo ? [] : originalPaytable(game, options, houseEdge);
  const odds = [...new Set(table)].sort((a, b) => a - b);
  const updateOption = (key: string, value: string | number) => {
    setLast(null);
    setOptions((previous) => ({ ...previous, [key]: value, ...(key === 'size' ? { tile: 1 } : {}) }));
  };

  async function play() {
    if (!user) return onRequireAuth();
    if (pending.current || paused || isImpossibleHilo) return;
    pending.current = true;
    setBusy(true);
    setLast(null);
    setError('');
    const { serverSeedHash, clientSeed, nonce } = user.fairness;
    try {
      const response = await apiRequest<{ user: ClientUser; bet: BetRecord; outcome: OriginalOutcome }>(`/api/games/originals/${game}/play`, {
        method: 'POST',
        body: JSON.stringify({ betAmount: Number(amount), walletType, options, commitment: { serverSeedHash, clientSeed, nonce } }),
      });
      onUserUpdate(response.user);
      onBetCompleted(response.bet);
      setLast(response);
      if (response.bet.won) soundFX.win();
      else if (response.bet.payoutAmount < response.bet.betAmount) soundFX.bust();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const fresh = (err.data as { user?: ClientUser }).user;
        if (fresh) onUserUpdate(fresh);
      }
      setError(err instanceof Error ? err.message : 'Unable to play this round.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const outcome = last?.outcome;
  const gridWidth = game === 'moles' ? 3 : Number(options.size);
  return (
    <div className="original-round" data-game={game}>
      <section className="original-stage" aria-label={`${NEW_ORIGINAL_LABELS[game]} board`}>
        <div className="original-stage-heading">
          <span>HOURDROP ORIGINALS <ChevronRight size={13} /> {spec.mode.toUpperCase()}</span>
          <h2>{NEW_ORIGINAL_LABELS[game]}</h2>
          <p>{spec.rule}</p>
        </div>
        <div className="original-visual" aria-busy={busy}>
          {spec.mode === 'drop' && <Plinko key={last?.bet.id ?? 'ready'} rows={Number(options.rows)} path={outcome?.path} reduced={reduced} />}
          {spec.mode === 'spin' && <Wheel key={last?.bet.id ?? 'ready'} values={game === 'wheel' ? table : Array.from({ length: 6 }, (_, i) => i < Number(options.traps) ? 'Trap' : 'Safe')}
            index={outcome?.index} reduced={reduced} />}
          {game === 'marble-race' && <MarbleRace key={last?.bet.id ?? 'ready'} marks={outcome?.marks} selected={String(options.marble)} reduced={reduced} />}
          {game === 'darts' && <Dartboard key={last?.bet.id ?? 'ready'} path={outcome?.path} reduced={reduced} />}
          {tileField && (
            <div className="original-tiles" style={{ gridTemplateColumns: `repeat(${gridWidth}, minmax(0,1fr))` }} aria-label={tileField.label}>
              {tileField.values.map((tile, i) => (
                <motion.button type="button" key={tile}
                  disabled={busy || paused} aria-pressed={options.tile === tile}
                  className="original-mark" data-state={options.tile === tile ? 'pick' : outcome?.marks[i]?.state}
                  onClick={() => updateOption('tile', tile)}
                  aria-label={`${tileField.label} ${tile}${outcome?.marks[i] ? ': ' + outcome.marks[i].label : ''}`}
                  animate={outcome && !reduced ? { scale: [1, .88, 1] } : { scale: 1 }}
                  transition={{ duration: .3, delay: Math.min(.5, i * .018) }}>
                  {outcome?.marks[i]?.label ?? tile}
                </motion.button>
              ))}
            </div>
          )}
          {outcome && !tileField && (spec.mode !== 'spin' && game !== 'darts' && game !== 'marble-race') && (
            <Marks key={last.bet.id} marks={outcome.marks} mode={spec.mode} reduced={reduced} />
          )}
          {!outcome && !tileField && !['drop', 'spin'].includes(spec.mode) && game !== 'darts' && game !== 'marble-race' && (
            <div className="original-emblem" aria-hidden="true">{spec.icon}</div>
          )}
        </div>
        <div className="original-result" aria-live="polite">
          {busy ? 'Waiting for the server…' : last ? (
            <>
              <div>
                <strong>{last.outcome.summary}</strong>
                <span>{multiplier(last.bet.multiplier)} · {money(last.bet.payoutAmount)} USDT paid</span>
              </div>
              {onProof && <button type="button" onClick={() => onProof(last.bet)}><ShieldCheck size={16} /> Verify round</button>}
            </>
          ) : <span>Pick your settings to start a round.</span>}
        </div>
      </section>
      <section className="original-slip">
        <h3>Place your bet</h3>
        <BetControls user={user} rates={rates} walletType={walletType} setWalletType={onWalletTypeChange}
          betAmount={amount} setBetAmount={setAmount} disabled={busy || paused} />
        <div className="original-options">
          {fields.filter((field) => field.key !== 'tile').map((field) => (
            <label key={field.key}>
              {field.label}
              <select value={options[field.key]} disabled={busy || paused}
                onChange={(event) => {
                  const value = field.values.find((item) => String(item) === event.target.value);
                  if (value !== undefined) updateOption(field.key, value);
                }}>
                {field.values.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          ))}
        </div>
        {odds.length > 0 && (
          <details className="original-odds">
            <summary>Possible payouts</summary>
            <div>{odds.map(multiplier).join(' · ')}</div>
            <p>Before wallet rounding and payout limits.</p>
          </details>
        )}
        {isImpossibleHilo && <p className="text-xs">Choose an attainable direction for this reference rank.</p>}
        {error && <p role="alert" className="original-error">{error}</p>}
        <button type="button" className="original-submit"
          disabled={busy || paused || (Boolean(user) && (isImpossibleHilo || !(Number(amount) > 0)))}
          onClick={play}>
          {paused ? 'Game paused' : busy ? 'Settling round…' : user ? 'Play round' : 'Sign in to play'}
        </button>
      </section>
    </div>
  );
}
