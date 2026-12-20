/** Rainbot chat messages that Admin can switch off or reword. Pure module (shared by server + admin UI). */
export type RainbotMessageKey =
  | 'balanceStart'
  | 'balanceReport'
  | 'wagerStart'
  | 'wagerReport';

export interface RainbotMessageSetting {
  enabled?: boolean;
  /** Empty string = use the built-in default. */
  template?: string;
}

export interface RainbotMessageDef {
  key: RainbotMessageKey;
  label: string;
  placeholders: string[];
  defaultTemplate: string;
}

export const RAINBOT_MESSAGE_DEFS: RainbotMessageDef[] = [
  {
    key: 'balanceStart',
    label: 'Balance Rain started',
    placeholders: ['manual', 'roundId', 'schedule', 'minBalance', 'joinMinutes', 'percent', 'maxClaim'],
    defaultTemplate:
      '{manual}Rain Round {roundId} started — {schedule}! Hold >= ${minBalance} USDT in Main Wallet and click "Join Rain" in the last {joinMinutes}m before the drop ({percent}%, max ${maxClaim} USDT to Rain Wallet).',
  },
  {
    key: 'balanceReport',
    label: 'Balance Rain results report',
    placeholders: ['roundId', 'joiners', 'joinerWord', 'totalUsd', 'totalCrypto', 'currency', 'payouts'],
    defaultTemplate:
      'Balance Rain Drop ({roundId}) — {joiners} {joinerWord} paid totaling ${totalUsd} USD ({totalCrypto} {currency}). Payouts: {payouts}',
  },
  {
    key: 'wagerStart',
    label: 'Wager Rain started',
    placeholders: ['manual', 'roundId', 'pot', 'schedule', 'minWager', 'minOdd', 'lookbackDays'],
    defaultTemplate:
      '{manual}Wager Rain {roundId} started — ${pot} USDT Pot split equally among all joiners! {schedule}. Req: ${minWager} wagered @ >={minOdd}x odd in {lookbackDays}d.',
  },
  {
    key: 'wagerReport',
    label: 'Wager Rain results report',
    placeholders: ['roundId', 'pot', 'joiners', 'joinerWord', 'share', 'payouts'],
    defaultTemplate:
      'Wager Rain Drop ({roundId}) — ${pot} Pot split equally across {joiners} {joinerWord} (${share} USDT each). Payouts: {payouts}',
  },
];

export const RAINBOT_DEFAULT_NAME = 'Rainbot';

export function renderRainbotTemplate(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (_m, k: string) => (k in vars ? vars[k] : ''))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Returns the text to post, or null when Admin switched that message off. */
export function resolveRainbotMessage(
  settings:
    | {
        rainbotEnabled?: boolean;
        rainbotMessages?: Partial<Record<RainbotMessageKey, RainbotMessageSetting>>;
      }
    | undefined,
  key: RainbotMessageKey,
  vars: Record<string, string>
): string | null {
  if (settings?.rainbotEnabled === false) return null;
  const cfg = settings?.rainbotMessages?.[key];
  if (cfg?.enabled === false) return null;
  const def = RAINBOT_MESSAGE_DEFS.find((d) => d.key === key)!;
  const template = cfg?.template && cfg.template.trim() ? cfg.template : def.defaultTemplate;
  return renderRainbotTemplate(template, vars) || null;
}
