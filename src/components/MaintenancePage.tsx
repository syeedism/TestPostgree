import { useEffect, useState } from "react";
import type { ClientUser, SiteSettings } from "../types";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Full-screen poster shown to non-admin players while maintenance mode is on.
 * Everything comes from live site settings (updates the moment an admin changes them).
 */
export default function MaintenancePage({
  siteSettings,
  user,
  onSignIn,
}: {
  siteSettings: SiteSettings;
  user: ClientUser | null;
  onSignIn?: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  useEffect(() => {
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(c);
  }, []);

  const m = {
    headline: siteSettings.maintenanceHeadline || "UNDER MAINTENANCE",
    comebackAt: siteSettings.maintenanceComebackAt || null,
    updates: siteSettings.maintenanceUpdates || [],
  };
  const bal = user ? { balance: user.balances.USDT || 0, currency: "USDT" } : "signedout";

  const left = m.comebackAt ? Math.max(0, Math.floor((new Date(m.comebackAt).getTime() - now) / 1000)) : null;
  const parts = left === null ? null : [
    [Math.floor(left / 86400), "days"], [Math.floor((left % 86400) / 3600), "hours"],
    [Math.floor((left % 3600) / 60), "minutes"], [left % 60, "seconds"],
  ] as const;

  const money = (b: { balance: number; currency: string }) => `Total $${(b.balance + (user?.rainBalanceUsdt || 0) + (user?.bonusBalanceUsdt || 0)).toFixed(2)} ${b.currency}`;

  return (
    <div className="hd-m hd-overlay">
      <style>{CSS}</style>
      <div className="hd-glow" />
      <main>
        <section className="poster" aria-label="HourDrop maintenance poster">
          <div className="stage">
            <div className="row" aria-hidden="true">
              <span className="word hour">Hour</span>
              <svg className="glass" viewBox="0 0 80 150" role="img" aria-label="Hourglass">
                <defs>
                  <linearGradient id="hdg" x1="0" x2="1"><stop offset="0" stopColor="#f6dd6a" /><stop offset="1" stopColor="#d9b631" /></linearGradient>
                  <clipPath id="hdt"><path d="M10 22 H70 C70 52 46 62 44 75 H36 C34 62 10 52 10 22Z" /></clipPath>
                  <clipPath id="hdb"><path d="M36 75 H44 C46 88 70 98 70 128 H10 C10 98 34 88 36 75Z" /></clipPath>
                </defs>
                <path d="M14 2 H66 L74 14 V20 H6 V14Z" fill="url(#hdg)" />
                <path d="M6 130 H74 V136 L66 148 H14 L6 136Z" fill="url(#hdg)" />
                <path d="M10 22 H70 C70 52 46 62 44 75 C46 88 70 98 70 128 H10 C10 98 34 88 36 75 C34 62 10 52 10 22Z" fill="#141311" stroke="url(#hdg)" strokeWidth="5" strokeLinejoin="round" />
                <g clipPath="url(#hdt)"><rect className="sand-top" x="0" y="22" width="80" height="53" fill="#f0cf45" /></g>
                <g clipPath="url(#hdb)"><rect className="sand-bot" x="0" y="75" width="80" height="53" fill="#f0cf45" /></g>
                <rect className="stream" x="39" y="75" width="2" height="50" fill="#f0cf45" />
              </svg>
              <span className="word drop">Drop</span>
            </div>
          </div>
          <p className="banner">{m.headline}</p>
        </section>

        <section className="panel">
          <h2>We’ll be back in</h2>
          {parts ? (
            left === 0 ? <p className="done">We’re almost ready. Refresh to check.</p> : (
              <div className="clock" role="timer">
                {parts.map(([v, l]) => <div className="cell" key={l}><b>{pad(v)}</b><span>{l}</span></div>)}
              </div>
            )
          ) : <p className="when">The team hasn’t set a return time yet.</p>}
          {m.comebackAt && <p className="when">Expected back <strong>{fmt(m.comebackAt)}</strong></p>}
        </section>

        <section className="panel">
          <h2>Your balance</h2>
          {user && (
            <ul className="wallets">
              {[
                ["Main wallet", user.balances.USDT || 0],
                ["Rain wallet", user.rainBalanceUsdt || 0],
                ["Bonus wallet", user.bonusBalanceUsdt || 0],
              ].map(([label, v]) => (
                <li key={label as string}><span>{label}</span><b>${(v as number).toFixed(2)}</b></li>
              ))}
            </ul>
          )}
          <div className="bal">
            <output>{bal === "signedout" ? "Sign in to see it" : money(bal)}</output>
            <small>Safe and unchanged during maintenance</small>
          </div>
        </section>

        <section className="panel">
          <h2>Status board</h2>
          <ul className="board">
            {m.updates.length ? m.updates.map((u, i) => (
              <li key={u.id ?? i}><time dateTime={u.at}>{fmt(u.at)}</time><p>{u.text}</p></li>
            )) : <li><p className="err">No updates yet. Check back soon.</p></li>}
          </ul>
        </section>
        {!user && onSignIn && (
          <button type="button" className="hd-staff" onClick={onSignIn}>Sign in</button>
        )}
      </main>
    </div>
  );
}

/* Slow, calm timings: letters glide in over 5s, the hourglass turns once every 36s, the light drifts over 28s. */
const CSS = `
.hd-m.hd-overlay{position:fixed;inset:0;z-index:60;overflow-y:auto;overscroll-behavior:contain}
.hd-staff{align-self:center;background:none;border:1px solid var(--edge);color:var(--gold);border-radius:999px;padding:8px 22px;font:inherit;cursor:pointer}
.hd-m{--wall:#1d1c1a;--wall2:#2a2926;--ink:#f3ecdc;--mute:#a59f90;--red:#d8473a;--orange:#ea8230;--gold:#f0cf45;--edge:rgba(240,207,69,.28);
  min-height:100vh;background:#121110;color:var(--ink);font-family:"Chakra Petch",system-ui,sans-serif;
  padding:calc(16px + env(safe-area-inset-top,0px)) 16px calc(24px + env(safe-area-inset-bottom,0px));display:flex;justify-content:center;overflow-x:hidden;position:relative}
.hd-m *{box-sizing:border-box;margin:0}
.hd-glow{position:fixed;inset:0;background:radial-gradient(60% 40% at 50% 38%,rgba(234,130,48,.22),transparent 70%);pointer-events:none}
.hd-m main{position:relative;width:100%;max-width:460px;display:flex;flex-direction:column;gap:16px}
.poster{position:relative;aspect-ratio:3/3.6;border-radius:34px;overflow:hidden;border:1px solid var(--edge);
  background:radial-gradient(circle at 20% 15%,rgba(255,255,255,.04),transparent 40%),linear-gradient(160deg,var(--wall2),var(--wall) 60%);box-shadow:0 0 60px rgba(234,130,48,.16)}
.poster::before{content:"";position:absolute;inset:-20% -30%;background:linear-gradient(115deg,transparent 28%,rgba(255,236,190,.17) 40%,rgba(255,236,190,.04) 52%,transparent 60%);
  transform:translateX(-30%);animation:hdbeam 28s ease-in-out infinite alternate}
.poster::after{content:"";position:absolute;inset:0;opacity:.35;mix-blend-mode:overlay;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence baseFrequency='.8' numOctaves='2'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .6 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>")}
@keyframes hdbeam{to{transform:translateX(18%)}}
.stage{position:absolute;inset:0;display:grid;place-items:center;z-index:2}
.row{display:flex;align-items:center;justify-content:center;gap:clamp(6px,2vw,14px);width:100%}
.word{font-weight:700;font-size:clamp(46px,16vw,74px);letter-spacing:.02em;line-height:1;text-transform:uppercase}
.word.hour{color:var(--red);text-shadow:1px 1px #a8332a,2px 2px #a8332a,3px 3px #9a2d25,4px 4px #8c2820,5px 5px #7e231c,6px 6px #701f19,16px 18px 18px rgba(0,0,0,.55);animation:hdl 5s cubic-bezier(.16,.7,.2,1) both}
.word.drop{color:var(--orange);text-shadow:1px 1px #bb6522,2px 2px #bb6522,3px 3px #ab5a1e,4px 4px #9b501b,5px 5px #8b4618,6px 6px #7c3d15,16px 18px 18px rgba(0,0,0,.55);animation:hdr 5s cubic-bezier(.16,.7,.2,1) both}
@keyframes hdl{from{transform:translateX(-120%);opacity:0}}
@keyframes hdr{from{transform:translateX(120%);opacity:0}}
.glass{width:clamp(54px,17vw,78px);filter:drop-shadow(10px 14px 10px rgba(0,0,0,.55));animation:hdflip 36s cubic-bezier(.45,0,.25,1) 5s infinite}
@keyframes hdflip{0%,72%{transform:rotate(0)}92%,100%{transform:rotate(180deg)}}
.sand-top{transform-origin:50% 100%;animation:hddrain 36s linear 5s infinite}
.sand-bot{transform-origin:50% 100%;animation:hdfill 36s linear 5s infinite}
.stream{animation:hdstream 36s linear 5s infinite}
@keyframes hddrain{0%{transform:scaleY(1)}72%,100%{transform:scaleY(.05)}}
@keyframes hdfill{0%{transform:scaleY(.05)}72%,100%{transform:scaleY(1)}}
@keyframes hdstream{0%,70%{opacity:1}74%,100%{opacity:0}}
.banner{position:absolute;left:0;right:0;bottom:7%;z-index:3;text-align:center;font-weight:600;font-size:clamp(15px,4.6vw,19px);letter-spacing:.14em;color:var(--gold);animation:hdpulse 6s ease-in-out infinite}
@keyframes hdpulse{50%{opacity:.55}}
.panel{background:linear-gradient(180deg,#1f1e1b,#181715);border:1px solid rgba(255,255,255,.08);border-left:3px solid var(--gold);border-radius:6px 22px 22px 6px;padding:16px 18px}
.panel h2{font-size:15px;font-weight:600;color:var(--mute);margin-bottom:10px;letter-spacing:.04em}
.clock{display:flex;gap:8px}
.cell{flex:1;background:#12110f;border:1px solid rgba(255,255,255,.07);border-radius:10px;padding:10px 0 8px;text-align:center}
.cell b{display:block;font-size:30px;font-weight:700;color:var(--gold);font-variant-numeric:tabular-nums}
.cell span{font-size:12px;color:var(--mute)}
.when{margin-top:10px;font-size:14px;color:var(--mute)}.when strong{color:var(--ink);font-weight:600}
.done{font-size:20px;font-weight:700;color:var(--gold)}
.wallets{list-style:none;padding:0;margin:0 0 12px;display:grid;gap:6px}
.wallets li{display:flex;justify-content:space-between;font-size:14px;color:var(--mute)}
.wallets b{color:var(--ink);font-variant-numeric:tabular-nums}
.bal{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.bal output{font-size:34px;font-weight:700;font-variant-numeric:tabular-nums}
.bal small{font-size:13px;color:var(--mute);text-align:right;max-width:15ch}
.board{list-style:none;padding:0;display:flex;flex-direction:column;gap:12px}
.board li{padding-left:14px;border-left:2px solid var(--orange)}.board li:first-child{border-color:var(--gold)}
.board time{display:block;font-size:12px;color:var(--mute);margin-bottom:2px}
.board p{font-size:15px;line-height:1.45}.err{color:var(--mute);font-size:14px}
@media (prefers-reduced-motion:reduce){.hd-m *,.hd-m *::before{animation:none!important}}
`;
