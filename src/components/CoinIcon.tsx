import type { ChainCode } from '../lib/chains';

/** Round coin marks drawn in-house (simple shapes, no third-party artwork). */
export function CoinIcon({ coin, size = 36 }: { coin: string; size?: number }) {
  const c = coin.toUpperCase();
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
  if (c === 'SOL') {
    return (
      <svg {...common}>
        <defs>
          <linearGradient id="hd-sol-g" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#9945FF" />
            <stop offset="1" stopColor="#19FB9B" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="20" fill="#14121c" />
        <g fill="url(#hd-sol-g)">
          <path d="M13.4 25.2h14.9l-2.6 2.7H10.8z" />
          <path d="M13.4 12.1h14.9l-2.6 2.7H10.8z" />
          <path d="M25.7 18.6H10.8l2.6 2.7h14.9z" />
        </g>
      </svg>
    );
  }
  if (c === 'BNB') {
    return (
      <svg {...common}>
        <circle cx="20" cy="20" r="20" fill="#F3BA2F" />
        <text x="20" y="24.6" textAnchor="middle" fontSize="12" fontWeight="800" fill="#1E2026" fontFamily="sans-serif">BNB</text>
      </svg>
    );
  }
  if (c === 'TRX') {
    return (
      <svg {...common}>
        <circle cx="20" cy="20" r="20" fill="#E5262C" />
        <path d="M10.5 11.5l19 4.4-11 14.6zm3.2 2.4l4.9 12.4.7-8.6zm6.9 3.9l-.7 8.4 6.5-8.7zm-.2-1.3l5.5 1.1-8.6-3.3z" fill="#fff" />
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

const CHAIN_COLORS: Record<ChainCode, string> = {
  ERC20: '#627EEA',
  BEP20: '#F3BA2F',
  TRC20: '#E5262C',
  SOL: '#9945FF',
};

/** Small round network mark used in the network picker. */
export function ChainIcon({ chain, size = 20 }: { chain: ChainCode; size?: number }) {
  const label = chain === 'ERC20' ? 'E' : chain === 'BEP20' ? 'B' : chain === 'TRC20' ? 'T' : 'S';
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: CHAIN_COLORS[chain], fontSize: Math.round(size * 0.5) }}
    >
      {label}
    </span>
  );
}
