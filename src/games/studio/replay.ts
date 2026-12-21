import type { VaultRespinState } from './types.ts';

/** One spin of a server-played round (the client only replays it). */
export interface StudioSpinRec {
  phase: 'base' | 'bonus';
  /** MegawaysOutcome | HexOutcome | VaultBaseOutcome | ReactorOutcome | ArcadeDrumOutcome */
  outcome: any;
  /** vault only: hold & win respin states, in order */
  respins?: VaultRespinState[];
  /** win of this spin in bet multiples */
  winX: number;
}

export interface StudioRoundData {
  spins: StudioSpinRec[];
  bonusSpins: number;
  triggered: boolean;
}

export interface StudioPlayResult {
  round: StudioRoundData;
  /** authoritative payout in money (what the wallet receives) */
  payout: number;
  bet: number;
}
