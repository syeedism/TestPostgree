import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, WalletType } from '../../../types';
import { BET_STEPS } from '../../../games/studio/catalog';
import { getKenoPayTable, type KenoDrawResult } from '../../../games/studio/kenoEngine';
import { slotAudio } from '../../../lib/studioAudio';
import { KenoCabinet, type KenoPlayConfig } from './KenoCabinet';

interface Props {
  user: ClientUser | null;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (bet: BetRecord) => void;
  onRequireAuth: () => void;
  onExit?: () => void;
}

interface ServerPlay {
  multiplier: number;
  payout: number;
  bet: BetRecord;
  user: ClientUser;
  data: Omit<KenoDrawResult, 'bet' | 'multiplier' | 'payout' | 'table'>;
}

function balanceOf(user: ClientUser | null, w: WalletType): number {
  if (!user) return 0;
  if (w === 'rain') return user.rainBalanceUsdt ?? 0;
  if (w === 'bonus') return user.bonusBalanceUsdt ?? 0;
  return user.balances?.USDT ?? 0;
}
const NEXT_WALLET: Record<WalletType, WalletType> = { main: 'bonus', bonus: 'rain', rain: 'main' };

/** Golden Keno: the server draws the balls with the real wallet; the cabinet reveals them. */
export function StudioKenoGame({ user, walletType: controlledWallet, onWalletTypeChange, onUserUpdate, onBetCompleted, onRequireAuth, onExit }: Props) {
  const [ownWallet, setOwnWallet] = useState<WalletType>('main');
  const walletType = controlledWallet ?? ownWallet;
  const setWalletType = onWalletTypeChange ?? setOwnWallet;
  const [bet, setBet] = useState(0.1);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(() => slotAudio.isMuted());
  const [held, setHeld] = useState(0);
  const pending = useRef<ServerPlay | null>(null);

  const onPlay = useCallback(
    async (cfg: KenoPlayConfig): Promise<KenoDrawResult> => {
      if (!user) {
        onRequireAuth();
        throw new Error('Log in to play.');
      }
      soundFX.click();
      const res = await apiRequest<ServerPlay>('/api/games/originals/golden-keno/play', {
        method: 'POST',
        body: JSON.stringify({ walletType, betAmount: bet, params: cfg }),
      });
      pending.current = res;
      setHeld(bet);
      return {
        ...res.data,
        bet,
        multiplier: res.multiplier,
        payout: res.payout,
        table: getKenoPayTable(cfg.boardSize, cfg.picks.length, cfg.mode),
      };
    },
    [user, walletType, bet, onRequireAuth]
  );

  const onRoundDone = useCallback(() => {
    const res = pending.current;
    pending.current = null;
    if (res) {
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
    }
    setHeld(0);
  }, [onUserUpdate, onBetCompleted]);

  slotAudio.setMuted(muted);

  const node = (
    <KenoCabinet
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
