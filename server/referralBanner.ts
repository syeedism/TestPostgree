import fs from 'node:fs';
import path from 'node:path';

let logo: string | null | undefined;
function logoDataUri(): string | null {
  if (logo !== undefined) return logo;
  logo = null;
  for (const dir of ['dist', 'public']) {
    try {
      const buf = fs.readFileSync(path.join(process.cwd(), dir, 'pwa-192x192.png'));
      logo = `data:image/png;base64,${buf.toString('base64')}`;
      break;
    } catch {
      /* try the next folder */
    }
  }
  return logo;
}

/** A 1200x630 share banner with the HourDrop logo and the player's referral code. The code is already validated. */
export function renderReferralBannerSvg(code: string): string {
  const img = logoDataUri();
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b0a08"/><stop offset="0.6" stop-color="#1c1608"/><stop offset="1" stop-color="#0b0a08"/></linearGradient>
<linearGradient id="holo" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#facc15" stop-opacity="0.0"/><stop offset="0.35" stop-color="#22d3ee" stop-opacity="0.22"/><stop offset="0.65" stop-color="#a855f7" stop-opacity="0.22"/><stop offset="1" stop-color="#f59e0b" stop-opacity="0.0"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#f97316"/></linearGradient>
</defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<rect width="1200" height="630" fill="url(#holo)"/>
<rect x="24" y="24" width="1152" height="582" rx="28" fill="none" stroke="#f5b301" stroke-opacity="0.55" stroke-width="3"/>
${img ? `<image href="${img}" xlink:href="${img}" x="90" y="90" width="150" height="150"/>` : ''}
<text x="270" y="170" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="800" fill="url(#gold)">HourDrop</text>
<text x="270" y="225" font-family="Arial, Helvetica, sans-serif" font-size="28" fill="#d6d3d1">Provably fair USDT casino</text>
<text x="90" y="355" font-family="Arial, Helvetica, sans-serif" font-size="40" fill="#e7e5e4">Join with my code and play</text>
<rect x="90" y="395" width="620" height="130" rx="20" fill="#000" fill-opacity="0.45" stroke="#f5b301" stroke-width="3"/>
<text x="400" y="480" text-anchor="middle" font-family="'Courier New', monospace" font-size="78" font-weight="800" letter-spacing="8" fill="#fde047">${code}</text>
<text x="1110" y="560" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#f5b301">hourdrop.online/?ref=${code}</text>
</svg>`;
}
