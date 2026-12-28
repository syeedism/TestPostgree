import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, WalletType } from '../../../types';
import { BET_STEPS } from '../../../games/studio/catalog';
import type { SnakesRiskMode } from '../../../games/studio/snakesEngine';
import { slotAudio } from '../../../lib/studioAudio';
import { SnakesCabinet, type SnakesResume, type SnakesRollResult } from './SnakesCabinet';

interface Props {
  user: ClientUser | null;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (bet: BetRecord) => void;
  onRequireAuth: () => void;
  onExit?: () => void;
}

interface StepRes {
  finished: boolean;
  won?: boolean;
  multiplier?: number;
  payout?: number;
  bet?: BetRecord;
  user: ClientUser;
  session?: NonNullable<ClientUser['activeOriginals']>;
  state?: { rolls?: { dice: number }[] };
}

function balanceOf(user: ClientUser | null, w: WalletType): number {
  if (!user) return 0;
  if (w === 'rain') return user.rainBalanceUsdt ?? 0;
  if (w === 'bonus') return user.bonusBalanceUsdt ?? 0;
  return user.balances?.USDT ?? 0;
}
const NEXT_WALLET: Record<WalletType, WalletType> = { main: 'bonus', bonus: 'rain', rain: 'main' };
const KIT = 'snakes-ladders';

/** Snakes & Ladders: every die is rolled by the server; the wallet updates when a round has finished playing out. */
export function StudioSnakesGame({ user, walletType: controlledWallet, onWalletTypeChange, onUserUpdate, onBetCompleted, onRequireAuth, onExit }: Props) {
  const [ownWallet, setOwnWallet] = useState<WalletType>('main');
  const session = user?.activeOriginals?.kitId === KIT ? user.activeOriginals : null;
  const walletType = controlledWallet ?? (session?.walletType as WalletType | undefined) ?? ownWallet;
  const setWalletType = onWalletTypeChange ?? setOwnWallet;
  const [bet, setBet] = useState(session?.betAmount ?? 0.1);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(() => slotAudio.isMuted());
  /** The finished-round response waits here until the animation is over. */
  const pending = useRef<StepRes | null>(null);
  /** Wallet shown while a round is open (the stake already left the server-side balance). */
  const [shownUser, setShownUser] = useState<ClientUser | null>(null);
  const resume = useRef<SnakesResume | null>(
    session
      ? {
          mode: session.state.mode as SnakesRiskMode,
          tile: Number(session.state.tile) || 1,
          shields: Number(session.state.shields) || 1,
          rolls: Number(session.state.step) || 0,
          bet: session.betAmount,
        }
      : null
  );

  const call = useCallback(async (path: string, body: Record<string, unknown>) => {
    soundFX.click();
    return apiRequest<StepRes>(`/api/games/originals/${KIT}/${path}`, { method: 'POST', body: JSON.stringify(body) });
  }, []);

  const onStart = useCallback(
    async (mode: SnakesRiskMode) => {
      if (!user) {
        onRequireAuth();
        throw new Error('Log in to play.');
      }
      const res = await call('start', { walletType, betAmount: bet, params: { mode } });
      setShownUser(res.user);
      onUserUpdate(res.user);
    },
    [user, call, walletType, bet, onRequireAuth, onUserUpdate]
  );

  const onRoll = useCallback(async (): Promise<SnakesRollResult> => {
    const res = await call('step', { action: {} });
    const rolls = res.state?.rolls ?? (res.session?.state.rolls as { dice: number }[] | undefined) ?? [];
    const dice = rolls[rolls.length - 1]?.dice ?? 1;
    if (res.finished) {
      pending.current = res;
      return { dice, finished: true, payout: res.payout ?? 0, multiplier: res.multiplier ?? 0 };
    }
    setShownUser(res.user);
    onUserUpdate(res.user);
    return { dice, finished: false, payout: 0, multiplier: Number(res.session?.state.multiplier) || 0 };
  }, [call, onUserUpdate]);

  const onCashout = useCallback(async () => {
    const res = await call('cashout', {});
    pending.current = res;
    return { payout: res.payout ?? 0, multiplier: res.multiplier ?? 0 };
  }, [call]);

  const onRoundDone = useCallback(() => {
    const res = pending.current;
    pending.current = null;
    if (res) {
      onUserUpdate(res.user);
      if (res.bet) onBetCompleted(res.bet);
    }
    setShownUser(null);
  }, [onUserUpdate, onBetCompleted]);

  slotAudio.setMuted(muted);

  // While a finished round is still animating, show the balance as it was before the payout.
  const shown = shownUser ?? user;
  const node = (
    <SnakesCabinet
      balance={balanceOf(shown, walletType)}
      bet={bet}
      muted={muted}
      turbo={turbo}
      walletLabel={walletType}
      onWalletToggle={() => setWalletType(NEXT_WALLET[walletType] ?? 'main')}
      resume={resume.current}
      onBackToLobby={() => onExit?.()}
      onBetChange={(b) => setBet(Math.min(BET_STEPS[BET_STEPS.length - 1], Math.max(BET_STEPS[0], b)))}
      onToggleMute={() => setMuted((m) => !m)}
      onToggleTurbo={() => setTurbo((t) => !t)}
      onStart={onStart}
      onRoll={onRoll}
      onCashout={onCashout}
      onRoundDone={onRoundDone}
    />
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
