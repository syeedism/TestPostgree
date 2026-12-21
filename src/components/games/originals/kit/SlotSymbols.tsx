import { ORB_BASE, SCATTER, SYMBOLS } from '../../../../lib/slotConfig';

/**
 * Gilded Hourglass symbols, drawn as inline SVG so no image files are needed.
 * <SlotDefs /> must be rendered once on the page; the symbols reference its gradients.
 */
export function SlotDefs() {
  const stops = (id: string, a: string, b: string, c: string) => (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={a} />
      <stop offset="0.55" stopColor={b} />
      <stop offset="1" stopColor={c} />
    </linearGradient>
  );
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {stops('sl-gold', '#fff1b8', '#f1bf4a', '#a8701a')}
        {stops('sl-ruby', '#ff8a8a', '#d6283c', '#7a0f24')}
        {stops('sl-topaz', '#fff0a0', '#f5a623', '#b9650c')}
        {stops('sl-emerald', '#9dfbc6', '#1fb87a', '#0b6a49')}
        {stops('sl-sapphire', '#a9d2ff', '#3a7bea', '#1c3a92')}
        {stops('sl-maroon', '#c2566a', '#7d1f35', '#3d0b18')}
        <radialGradient id="sl-pearl" cx="0.35" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#efe4d4" />
          <stop offset="1" stopColor="#a99a86" />
        </radialGradient>
        <radialGradient id="sl-orb" cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#fff6c9" />
          <stop offset="0.45" stopColor="#f6c445" />
          <stop offset="1" stopColor="#a8650f" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function Gem({ fill }: { fill: string }) {
  return (
    <g>
      <path d="M32 7 52 20 52 40 32 57 12 40 12 20Z" fill={`url(#${fill})`} stroke="#00000055" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 7 42 22 32 34 22 22Z" fill="#ffffff55" />
      <path d="M12 20 22 22 32 34 12 40Z" fill="#00000022" />
      <path d="M52 20 42 22 32 34 52 40Z" fill="#ffffff18" />
      <path d="M32 34 12 40 32 57 52 40Z" fill="#00000033" />
      <path d="M22 22 42 22" stroke="#ffffff66" strokeWidth="1.5" />
    </g>
  );
}

function Crown() {
  return (
    <g>
      <path d="M10 46 14 20 26 32 32 14 38 32 50 20 54 46Z" fill="url(#sl-gold)" stroke="#6b3f08" strokeWidth="2" strokeLinejoin="round" />
      <rect x="10" y="46" width="44" height="8" rx="2" fill="url(#sl-gold)" stroke="#6b3f08" strokeWidth="2" />
      <circle cx="32" cy="38" r="4.5" fill="url(#sl-ruby)" stroke="#4a0a18" strokeWidth="1" />
      <circle cx="20" cy="42" r="3" fill="url(#sl-sapphire)" />
      <circle cx="44" cy="42" r="3" fill="url(#sl-emerald)" />
      <circle cx="14" cy="18" r="2.6" fill="#fff4c4" />
      <circle cx="32" cy="12" r="2.8" fill="#fff4c4" />
      <circle cx="50" cy="18" r="2.6" fill="#fff4c4" />
    </g>
  );
}

function Goblet() {
  return (
    <g>
      <path d="M16 10H48C48 28 42 36 34 38V48H42V54H22V48H30V38C22 36 16 28 16 10Z" fill="url(#sl-gold)" stroke="#6b3f08" strokeWidth="2" strokeLinejoin="round" />
      <path d="M19 14H45C45 26 40 32 32 34 24 32 19 26 19 14Z" fill="url(#sl-maroon)" />
      <path d="M22 14 26 14 28 28 24 26Z" fill="#ffffff44" />
      <ellipse cx="32" cy="14" rx="13" ry="2.4" fill="#ffffff33" />
    </g>
  );
}

function Ring() {
  return (
    <g>
      <circle cx="32" cy="38" r="16" fill="none" stroke="url(#sl-gold)" strokeWidth="8" />
      <circle cx="32" cy="38" r="16" fill="none" stroke="#6b3f08" strokeWidth="1.2" opacity="0.6" />
      <path d="M32 8 42 17 32 28 22 17Z" fill="url(#sl-ruby)" stroke="#4a0a18" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 8 37 12.5 32 17 27 12.5Z" fill="#ffffff66" />
    </g>
  );
}

function Pearl() {
  return (
    <g>
      <circle cx="32" cy="34" r="19" fill="url(#sl-pearl)" stroke="#8a7a66" strokeWidth="1.5" />
      <ellipse cx="25" cy="26" rx="6" ry="4" fill="#ffffffcc" transform="rotate(-30 25 26)" />
    </g>
  );
}

function Hourglass() {
  return (
    <g>
      <rect x="14" y="7" width="36" height="7" rx="2" fill="url(#sl-gold)" stroke="#6b3f08" strokeWidth="1.5" />
      <rect x="14" y="50" width="36" height="7" rx="2" fill="url(#sl-gold)" stroke="#6b3f08" strokeWidth="1.5" />
      <path d="M18 14H46C46 26 38 29 36 32 38 35 46 38 46 50H18C18 38 26 35 28 32 26 29 18 26 18 14Z" fill="#fff6d8" fillOpacity="0.28" stroke="url(#sl-gold)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M22 17H42C41 24 36 27 34 30H30C28 27 23 24 22 17Z" fill="url(#sl-topaz)" opacity="0.95" />
      <path d="M24 47H40C39 41 35 38 32 36 29 38 25 41 24 47Z" fill="url(#sl-topaz)" />
      <rect x="31" y="30" width="2" height="8" fill="#f5a623" />
    </g>
  );
}

export function SlotSymbolIcon({ symbol, className }: { symbol: number; className?: string }) {
  let body: JSX.Element;
  if (symbol >= ORB_BASE) {
    const v = symbol - ORB_BASE;
    return (
      <svg viewBox="0 0 64 64" className={className} aria-label={`${v}x multiplier`}>
        <circle cx="32" cy="32" r="26" fill="url(#sl-orb)" stroke="#6b3f08" strokeWidth="2.5" />
        <circle cx="32" cy="32" r="21" fill="none" stroke="#fff3b0" strokeWidth="1.2" opacity="0.8" />
        <text
          x="32"
          y="39"
          textAnchor="middle"
          fontSize={v >= 100 ? 17 : 21}
          fontWeight="900"
          fontFamily="Outfit, DM Sans, sans-serif"
          fill="#5a0f22"
          stroke="#fff6c9"
          strokeWidth="0.8"
          paintOrder="stroke"
        >
          {v}x
        </text>
      </svg>
    );
  }
  if (symbol === SCATTER) body = <Hourglass />;
  else {
    switch (SYMBOLS[symbol]?.key) {
      case 'crown':
        body = <Crown />;
        break;
      case 'goblet':
        body = <Goblet />;
        break;
      case 'ring':
        body = <Ring />;
        break;
      case 'ruby':
        body = <Gem fill="sl-ruby" />;
        break;
      case 'topaz':
        body = <Gem fill="sl-topaz" />;
        break;
      case 'emerald':
        body = <Gem fill="sl-emerald" />;
        break;
      case 'sapphire':
        body = <Gem fill="sl-sapphire" />;
        break;
      default:
        body = <Pearl />;
    }
  }
  return (
    <svg viewBox="0 0 64 64" className={className} aria-label={symbol === SCATTER ? 'Free spins scatter' : SYMBOLS[symbol]?.name}>
      {body}
    </svg>
  );
}
