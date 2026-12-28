import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, WalletType } from '../../../types';
import { BET_STEPS, getSlotById } from '../../../games/studio/catalog';
import type { StudioPlayResult, StudioRoundData } from '../../../games/studio/replay';
import { slotAudio } from '../../../lib/studioAudio';
import { PatternSlotCabinet } from './PatternSlotCabinet';

interface Props {
  kitId: string;
  user: ClientUser | null;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (bet: BetRecord) => void;
  onRequireAuth: () => void;
  onExit?: () => void;
}

interface ServerPlay {
  payout: number;
  bet: BetRecord;
  user: ClientUser;
  data: { replay?: StudioRoundData & { scale?: number } };
}

function balanceOf(user: ClientUser | null, w: WalletType): number {
  if (!user) return 0;
  if (w === 'rain') return user.rainBalanceUsdt ?? 0;
  if (w === 'bonus') return user.bonusBalanceUsdt ?? 0;
  return user.balances?.USDT ?? 0;
}

const NEXT_WALLET: Record<WalletType, WalletType> = { main: 'bonus', bonus: 'rain', rain: 'main' } as Record<WalletType, WalletType>;

/**
 * HourDrop Studio pattern slots (Iron Verdict, Solar Hive, Vault Breaker, Forge Reactor, Neon Drum).
 * The server plays the whole round with the real wallet; the cabinet replays it and the wallet updates once
 * the animation is over.
 */
export function StudioPatternGame({ kitId, user, walletType: controlledWallet, onWalletTypeChange, onUserUpdate, onBetCompleted, onRequireAuth, onExit }: Props) {
  const slot = useMemo(() => getSlotById(kitId), [kitId]);
  const [ownWallet, setOwnWallet] = useState<WalletType>('main');
  const walletType = controlledWallet ?? ownWallet;
  const setWalletType = onWalletTypeChange ?? setOwnWallet;
  const [bet, setBet] = useState(0.1);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(() => slotAudio.isMuted());
  const [held, setHeld] = useState(0);
  const pending = useRef<ServerPlay | null>(null);

  const onPlay = useCallback(async (): Promise<StudioPlayResult> => {
    if (!user) {
      onRequireAuth();
      throw new Error('Log in to play.');
    }
    soundFX.click();
    const res = await apiRequest<ServerPlay>(`/api/games/originals/${kitId}/play`, {
      method: 'POST',
      body: JSON.stringify({ walletType, betAmount: bet, params: { bet } }),
    });
    const replay = res.data?.replay;
    if (!replay?.spins?.length) throw new Error('Round data missing. Please try again.');
    pending.current = res;
    setHeld(bet);
    return { round: { spins: replay.spins, bonusSpins: replay.bonusSpins, triggered: replay.triggered }, payout: res.payout, bet };
  }, [user, kitId, walletType, bet, onRequireAuth]);

  const onRoundDone = useCallback(() => {
    const res = pending.current;
    pending.current = null;
    if (res) {
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
    }
    setHeld(0);
  }, [onUserUpdate, onBetCompleted]);

  if (!slot) return <div className="p-4 text-sm text-slate-500">Unknown game.</div>;
  slotAudio.setMuted(muted);

  const node = (
    <PatternSlotCabinet
      slot={slot}
      balance={Math.max(0, balanceOf(user, walletType) - held)}
      bet={bet}
      muted={muted}
      turbo={turbo}
      walletLabel={walletType}
      onWalletToggle={() => setWalletType(NEXT_WALLET[walletType] ?? 'main')}
      onBackToLobby={() => onExit?.()}
      onBetChange={(b) => setBet(Math.min(BET_STEPS[BET_STEPS.length - 1], Math.max(BET_STEPS[0], b)))}
      onToggleMute={() => setMuted((m) => !m)}
      onToggleTurbo={() => setTurbo((t) => !t)}
      onPlay={onPlay}
      onRoundDone={onRoundDone}
    />
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
