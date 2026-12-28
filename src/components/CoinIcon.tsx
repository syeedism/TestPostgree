import type { ChainCode } from '../lib/chains';

/** Official coin and network logos, bundled locally (see public/assets/crypto/README.md). */
const LOGO: Record<string, string> = {
  BNB: '/assets/crypto/bnb.svg',
  SOL: '/assets/crypto/sol.svg',
  TRX: '/assets/crypto/trx.svg',
  ETH: '/assets/crypto/eth.svg',
};

function LogoImg({ src, size }: { src: string; size: number }) {
  return <img src={src} width={size} height={size} alt="" aria-hidden="true" draggable={false} className="shrink-0 rounded-full" style={{ width: size, height: size }} />;
}

/** Round coin marks: BNB, SOL, TRX and ETH use their official logos; USDT and USDC are drawn here. */
export function CoinIcon({ coin, size = 36 }: { coin: string; size?: number }) {
  const c = coin.toUpperCase();
  if (LOGO[c]) return <LogoImg src={LOGO[c]} size={size} />;
  const common = { width: size, height: size, viewBox: '0 0 40 40', 'aria-hidden': true as const };
  if (c === 'USDT') {
    return (
      <svg {...common}>
        <circle cx="20" cy="20" r="20" fill="#26A17B" />
        <path d="M11 11.5h18v4.2h-6.8v3.1c4.3.3 7.4 1.3 7.4 2.5s-3.1 2.2-7.4 2.5V31h-4.4v-7.2c-4.3-.3-7.4-1.3-7.4-2.5s3.1-2.2 7.4-2.5v-3.1H11z" fill="#fff" />
        <ellipse cx="20" cy="21.3" rx="6.6" ry="1.35" fill="#26A17B" />
      </svg>
    );
  }
  if (c === 'USDC') {
    return (
      <svg {...common}>
        <circle cx="20" cy="20" r="20" fill="#2775CA" />
        <circle cx="20" cy="20" r="12.5" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="15 4.6" />
        <text x="20" y="25.2" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff" fontFamily="sans-serif">$</text>
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="20" cy="20" r="20" fill="#475569" />
      <text x="20" y="25" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="sans-serif">
        {c.slice(0, 3)}
      </text>
    </svg>
  );
}

const CHAIN_LOGO: Record<ChainCode, string> = {
  ERC20: LOGO.ETH,
  BEP20: LOGO.BNB,
  TRC20: LOGO.TRX,
  SOL: LOGO.SOL,
};

/** Small round network logo used in the network picker. */
export function ChainIcon({ chain, size = 20 }: { chain: ChainCode; size?: number }) {
  return <LogoImg src={CHAIN_LOGO[chain]} size={size} />;
}
