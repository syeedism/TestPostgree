import { useEffect, useState } from "react";
import type { ClientUser, MaintenanceJob, SiteSettings } from "../types";
import MaintenanceGames from "./MaintenanceGames";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const pad = (n: number) => String(n).padStart(2, "0");

/* ---------- seven-segment digit ---------- */
const SEGS: Record<string, string> = {
  a: "12,4 48,4 42,12 18,12",
  b: "50,6 50,46 44,40 44,14",
  c: "50,54 50,94 44,86 44,60",
  d: "12,96 48,96 42,88 18,88",
  e: "10,54 10,94 16,86 16,60",
  f: "10,6 10,46 16,40 16,14",
  g: "12,50 18,44 42,44 48,50 42,56 18,56",
};
const DIGIT_MAP: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg",
  "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg",
};

function Digit({ ch, color }: { ch: string; color: string }) {
  const on = DIGIT_MAP[ch] || "";
  return (
    <svg className="hdm-digit" viewBox="0 0 60 100" aria-hidden="true">
      {Object.entries(SEGS).map(([k, pts]) => (
        <polygon
          key={k}
          points={pts}
          fill={on.includes(k) ? color : "rgba(255,255,255,0.055)"}
          style={on.includes(k) ? { filter: `drop-shadow(0 0 4px ${color})` } : undefined}
        />
      ))}
    </svg>
  );
}

function Logo() {
  return (
    <svg className="hdm-logo" viewBox="0 0 200 190" role="img" aria-label="HourDrop">
      <defs>
        <linearGradient id="hdmR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff4b3a" /><stop offset="1" stopColor="#b3201a" /></linearGradient>
        <linearGradient id="hdmO" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff9a3c" /><stop offset="1" stopColor="#d9561a" /></linearGradient>
        <linearGradient id="hdmY" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe45c" /><stop offset="1" stopColor="#e7a812" /></linearGradient>
      </defs>
      <g style={{ filter: "drop-shadow(0 10px 10px rgba(0,0,0,.6))" }}>
        {/* left C */}
        <path d="M72 30 L34 52 L22 70 V120 L34 138 L72 160 V138 L50 125 V65 L72 52 Z" fill="url(#hdmR)" stroke="#7d1510" strokeWidth="2" strokeLinejoin="round" />
        {/* right D */}
        <path d="M128 30 L166 52 L178 70 V120 L166 138 L128 160 V138 L150 125 V65 L128 52 Z" fill="url(#hdmO)" stroke="#8a3410" strokeWidth="2" strokeLinejoin="round" />
        {/* center bar + hourglass */}
        <path d="M100 6 L118 18 V64 H82 V18 Z" fill="url(#hdmY)" stroke="#9a6a08" strokeWidth="2" strokeLinejoin="round" />
        <path d="M100 184 L118 172 V126 H82 V172 Z" fill="url(#hdmY)" stroke="#9a6a08" strokeWidth="2" strokeLinejoin="round" />
        <path d="M82 66 H118 L108 95 L118 124 H82 L92 95 Z" fill="#1a1613" stroke="url(#hdmY)" strokeWidth="5" strokeLinejoin="round" />
        <path d="M89 72 H111 L100 92 Z" fill="#ffd23c" />
        <path d="M93 118 H107 L100 104 Z" fill="#ffd23c" />
        <rect x="99" y="92" width="2" height="14" fill="#ffd23c" />
      </g>
    </svg>
  );
}

// AEGT Verified badge (same certificate as the site footer). Image and link are served by aegtcheck.site.
const AEGT_CERTIFICATE_ID = "AEGT-2026-B574-E605";

function AegtBadge() {
  return (
    <a
      className="hdm-badge"
      href={`https://aegtcheck.site/verify?id=${AEGT_CERTIFICATE_ID}`}
      target="_blank"
      rel="noopener"
      title={`AEGT Verified: check certificate ${AEGT_CERTIFICATE_ID}`}
    >
      <img
        src={`https://aegtcheck.site/badge/${AEGT_CERTIFICATE_ID}`}
        alt={`AEGT Verified ${AEGT_CERTIFICATE_ID}`}
        width={260}
        height={84}
        decoding="async"
      />
    </a>
  );
}

function JobList({ jobs }: { jobs: MaintenanceJob[] }) {
  const current = jobs.findIndex((j) => !j.done);
  const doneCount = jobs.filter((j) => j.done).length;
  return (
    <section className="hdm-jobs" aria-label="Upgrade job list">
      <header>
        <span>JOB LIST</span>
        <span>{doneCount}/{jobs.length} DONE</span>
      </header>
      <ol>
        {jobs.map((j, i) => {
          const state = j.done ? "done" : i === current ? "live" : "todo";
          return (
            <li key={j.id} className={`hdm-job is-${state}`}>
              <span className="hdm-job-n">{j.done ? "✓" : i + 1}</span>
              <span className="hdm-job-t">{j.text}</span>
              <span className="hdm-job-s">{state === "done" ? "DONE" : state === "live" ? "IN PROGRESS" : "QUEUED"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Corner({ className }: { className: string }) {
  return (
    <svg className={`hdm-corner ${className}`} viewBox="0 0 120 120" aria-hidden="true">
      <path d="M2 2 H70 L96 28" fill="none" stroke="#f5a623" strokeWidth="2" />
      <path d="M2 2 V70 L28 96" fill="none" stroke="#e0402a" strokeWidth="2" />
      <path d="M14 14 H60 L80 34" fill="none" stroke="#f5a623" strokeWidth="1.2" opacity=".7" />
      <path d="M-4 30 L30 -4" stroke="#ff8a2a" strokeWidth="7" opacity=".85" />
    </svg>
  );
}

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

  const rawHeadline = siteSettings.maintenanceHeadline || "MAINTENANCE MODE";
  const headline = rawHeadline.toUpperCase() === "UNDER MAINTENANCE" ? "MAINTENANCE MODE" : rawHeadline;
  const comebackAt = siteSettings.maintenanceComebackAt || null;
  const updates = siteSettings.maintenanceUpdates || [];
  const jobs = siteSettings.maintenanceJobs || [];
  const showBadge = siteSettings.maintenanceShowBadge !== false;
  const statusText = siteSettings.maintenanceStatusText ?? "SYSTEM UPGRADE IN PROGRESS";
  const progress = typeof siteSettings.maintenanceProgressPct === "number" ? siteSettings.maintenanceProgressPct : null;

  // Admin status bar: shows the newest update and rotates when there are several.
  const [statusIdx, setStatusIdx] = useState(0);
  useEffect(() => {
    if (updates.length < 2) return;
    const t = setInterval(() => setStatusIdx((i) => i + 1), 5000);
    return () => clearInterval(t);
  }, [updates.length]);
  const statusUpdate = updates.length ? updates[statusIdx % updates.length] : null;

  const left = comebackAt ? Math.max(0, Math.floor((new Date(comebackAt).getTime() - now) / 1000)) : null;
  const hh = left === null ? "--" : pad(Math.floor(left / 3600));
  const mm = left === null ? "--" : pad(Math.floor((left % 3600) / 60));
  const ss = left === null ? "--" : pad(left % 60);
  const groups: [string, string][] = [[hh, "#ff5a3c"], [mm, "#ffa11f"], [ss, "#ffd23c"]];

  const total = user ? (user.balances.USDT || 0) + (user.rainBalanceUsdt || 0) + (user.bonusBalanceUsdt || 0) : null;

  return (
    <div className="hdm hdm-overlay">
      <style>{CSS}</style>
      <main>
        <section className="hdm-card" aria-label="HourDrop maintenance">
          <Corner className="tl" /><Corner className="tr" /><Corner className="bl" /><Corner className="br" />
          <div className="hdm-frame" aria-hidden="true" />
          <div className="hdm-inner">
            <Logo />
            <h1 className="hdm-title">{headline}</h1>
            {showBadge && <AegtBadge />}

            <div className="hdm-clock" role="timer" aria-label="Time until maintenance ends">
              {groups.map(([val, color], gi) => (
                <div className="hdm-group" key={gi}>
                  {val.split("").map((ch, i) => (ch === "-" ? <span key={i} className="hdm-dash" style={{ color }}>-</span> : <Digit key={i} ch={ch} color={color} />))}
                  {gi < 2 && <span className="hdm-colon" aria-hidden="true"><i /><i /></span>}
                </div>
              ))}
            </div>
            <p className="hdm-when">
              {comebackAt
                ? left === 0
                  ? "Almost ready — refresh in a moment"
                  : <>Expected back <strong>{fmt(comebackAt)}</strong></>
                : "The team hasn’t set a return time yet"}
            </p>

            {jobs.length > 0 && <JobList jobs={jobs} />}

            {progress !== null && (
              <div className="hdm-progress">
                <p>{statusText ? `${statusText} - ${progress}%` : `${progress}%`}</p>
                <div className="hdm-bar"><span style={{ width: `${progress}%` }} /></div>
              </div>
            )}

            {statusUpdate && (
              <div className="hdm-status" role="status" aria-live="polite">
                <span className="hdm-status-tag">STATUS UPDATE</span>
                <p key={statusUpdate.id}>{statusUpdate.text}</p>
                <time dateTime={statusUpdate.at}>{fmt(statusUpdate.at)}</time>
              </div>
            )}

            <div className="hdm-safe">
              <p>YOUR BALANCE IS SAFE</p>
              {total === null ? (
                <div className="hdm-amt hdm-signin">
                  <span>Sign in to see it</span>
                  {onSignIn && <button type="button" onClick={onSignIn}>Sign in</button>}
                </div>
              ) : (
                <>
                  <div className="hdm-amt">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5Zm-3 8V6a3 3 0 1 1 6 0v3H9Zm3 4a2 2 0 0 1 1 3.7V19h-2v-2.3A2 2 0 0 1 12 13Z" /></svg>
                    <output>${total.toFixed(2)}</output>
                  </div>
                  <small>
                    Main ${(user!.balances.USDT || 0).toFixed(2)} · Rain ${(user!.rainBalanceUsdt || 0).toFixed(2)} · Bonus ${(user!.bonusBalanceUsdt || 0).toFixed(2)}
                  </small>
                </>
              )}
            </div>
          </div>
        </section>

        <MaintenanceGames signedIn={Boolean(user)} onSignIn={onSignIn} />

        {updates.length > 0 && (
          <section className="hdm-board">
            <h2>Status board</h2>
            <ul>
              {updates.map((u) => (
                <li key={u.id}><time dateTime={u.at}>{fmt(u.at)}</time><p>{u.text}</p></li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

const CSS = `
.hdm{--gold:#ffc83a;--ora:#ff8a1f;--red:#e0402a;--ink:#f6ecd6;--mute:#b3a98f;
  font-family:"Chakra Petch","Rajdhani",system-ui,sans-serif;color:var(--ink);background:#101010;
  background-image:radial-gradient(70% 45% at 50% 18%,rgba(255,120,30,.16),transparent 70%),radial-gradient(circle at 15% 85%,rgba(224,64,42,.10),transparent 45%)}
.hdm *{box-sizing:border-box;margin:0}
.hdm.hdm-overlay{position:fixed;inset:0;z-index:60;overflow-y:auto;overscroll-behavior:contain;display:flex;justify-content:center;
  padding:calc(14px + env(safe-area-inset-top,0px)) 14px calc(24px + env(safe-area-inset-bottom,0px))}
.hdm main{width:100%;max-width:470px;display:flex;flex-direction:column;gap:16px;margin:auto 0}
.hdm-card{position:relative;border-radius:22px;background:linear-gradient(170deg,#1d1c1c,#131313 60%);padding:clamp(22px,6vw,34px) clamp(18px,5vw,30px) clamp(24px,6vw,34px);
  box-shadow:0 0 0 1px rgba(255,160,40,.25),0 0 70px rgba(255,110,20,.22),inset 0 0 60px rgba(0,0,0,.6);overflow:hidden}
.hdm-card::before{content:"";position:absolute;inset:0;background-image:radial-gradient(1.2px 1.2px at 12% 22%,rgba(255,170,60,.7),transparent),radial-gradient(1px 1px at 80% 14%,rgba(255,170,60,.6),transparent),radial-gradient(1.4px 1.4px at 66% 72%,rgba(255,120,40,.5),transparent),radial-gradient(1px 1px at 30% 88%,rgba(255,200,80,.5),transparent),radial-gradient(1px 1px at 90% 55%,rgba(255,150,50,.5),transparent);animation:hdmTw 6s ease-in-out infinite alternate;pointer-events:none}
@keyframes hdmTw{to{opacity:.35}}
.hdm-frame{position:absolute;inset:10px;border:1px solid rgba(255,140,40,.55);border-radius:14px;pointer-events:none}
.hdm-frame::after{content:"";position:absolute;inset:6px;border:1px solid rgba(224,64,42,.55);border-radius:10px}
.hdm-corner{position:absolute;width:74px;height:74px;pointer-events:none;filter:drop-shadow(0 0 6px rgba(255,140,40,.7))}
.hdm-corner.tl{top:0;left:0}.hdm-corner.tr{top:0;right:0;transform:scaleX(-1)}
.hdm-corner.bl{bottom:0;left:0;transform:scaleY(-1)}.hdm-corner.br{bottom:0;right:0;transform:scale(-1,-1)}
.hdm-inner{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center;gap:clamp(12px,3.4vw,18px)}
.hdm-logo{width:clamp(96px,28vw,130px);animation:hdmFloat 5s ease-in-out infinite}
@keyframes hdmFloat{50%{transform:translateY(-4px)}}
.hdm-title{font-weight:800;text-transform:uppercase;line-height:1.02;letter-spacing:.01em;font-size:clamp(34px,10.6vw,52px);
  background:linear-gradient(180deg,#fff0a0 0%,#ffc83a 42%,#f08a14 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 2px 0 #b3520e) drop-shadow(0 5px 0 #8a3a0a) drop-shadow(0 12px 14px rgba(0,0,0,.65));text-wrap:balance}
.hdm-clock{width:100%;display:flex;justify-content:center;align-items:center;gap:clamp(4px,1.6vw,10px);padding:clamp(12px,3.6vw,18px) clamp(10px,3vw,16px);
  background:linear-gradient(180deg,#1b1b1b,#101010);border-radius:12px;border:2px solid rgba(255,150,40,.55);
  box-shadow:0 0 0 3px rgba(224,64,42,.35),0 0 26px rgba(255,120,20,.35),inset 0 0 20px rgba(0,0,0,.8)}
.hdm-group{display:flex;align-items:center;gap:clamp(2px,1vw,6px)}
.hdm-digit{width:clamp(26px,8.6vw,42px);height:auto;aspect-ratio:3/5}
.hdm-dash{font-weight:800;font-size:clamp(30px,9vw,44px);width:clamp(26px,8.6vw,42px);text-align:center}
.hdm-colon{display:flex;flex-direction:column;gap:clamp(8px,2.6vw,14px);margin:0 clamp(2px,1vw,6px)}
.hdm-colon i{width:clamp(5px,1.6vw,8px);height:clamp(5px,1.6vw,8px);background:#ffc83a;box-shadow:0 0 8px #ffa11f;display:block}
.hdm-when{font-size:13px;color:var(--mute);margin-top:-4px}
.hdm-when strong{color:var(--gold)}
.hdm-progress{width:100%}
.hdm-progress p{font-weight:700;font-size:clamp(13px,3.8vw,16px);letter-spacing:.03em;color:#ffb62e;margin-bottom:8px;text-shadow:0 1px 6px rgba(255,120,20,.45)}
.hdm-bar{height:clamp(16px,4.6vw,22px);border-radius:5px;background:#0c0c0c;border:2px solid rgba(255,160,40,.6);box-shadow:0 0 14px rgba(255,120,20,.25),inset 0 0 8px #000;padding:2px;overflow:hidden}
.hdm-bar span{display:block;height:100%;border-radius:2px;background:linear-gradient(90deg,#d8281e,#ff8a1f 55%,#ffe05a);box-shadow:0 0 12px rgba(255,160,40,.7);transition:width .6s ease}
.hdm-status{width:100%;text-align:left;padding:10px 14px 9px;border-radius:10px;background:linear-gradient(180deg,#1b1a19,#121212);border:1px solid rgba(255,160,40,.45);box-shadow:inset 0 0 14px rgba(0,0,0,.7)}
.hdm-status-tag{display:inline-block;font-size:10px;font-weight:800;letter-spacing:.14em;color:#1b1208;background:linear-gradient(90deg,#ffd23c,#ff8a1f);border-radius:4px;padding:2px 7px}
.hdm-status p{font-size:clamp(13px,3.7vw,15px);line-height:1.35;margin-top:6px;color:var(--ink);animation:hdmIn .5s ease}
.hdm-status time{display:block;font-size:11px;color:var(--mute);margin-top:3px}
@keyframes hdmIn{from{opacity:0;transform:translateY(4px)}}
.hdm-safe{position:relative;width:100%;padding:clamp(14px,4vw,20px) 14px;border-radius:16px;border:2px solid rgba(255,160,40,.6);
  background:linear-gradient(180deg,#191817,#0f0f0f);box-shadow:0 0 0 3px rgba(224,64,42,.25),0 0 22px rgba(255,120,20,.25),inset 0 0 18px rgba(0,0,0,.7);}
.hdm-safe>p{font-weight:700;font-size:clamp(15px,4.6vw,20px);color:#ffb62e;letter-spacing:.02em}
.hdm-amt{display:flex;align-items:center;justify-content:center;gap:clamp(8px,2.6vw,14px);margin-top:6px;color:#ffc83a}
.hdm-amt svg{width:clamp(30px,9vw,44px);height:auto;filter:drop-shadow(0 0 8px rgba(255,160,40,.6))}
.hdm-amt output{font-weight:800;font-size:clamp(38px,12vw,58px);line-height:1;font-variant-numeric:tabular-nums;color:#ffd23c;text-shadow:0 2px 0 #b3520e,0 4px 0 #8a3a0a,0 8px 14px rgba(0,0,0,.6)}
.hdm-safe small{display:block;margin-top:8px;font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums}
.hdm-signin{flex-direction:column;gap:10px;font-size:17px;font-weight:700}
.hdm-signin button{background:linear-gradient(90deg,#ffd23c,#ff8a1f);color:#1b1208;border:0;border-radius:999px;padding:9px 28px;font:700 14px inherit;cursor:pointer}
.hdm-board{background:#171616;border:1px solid rgba(255,160,40,.3);border-radius:16px;padding:16px}
.hdm-board h2{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);margin-bottom:10px}
.hdm-board ul{list-style:none;padding:0;display:grid;gap:12px}
.hdm-board li{border-left:2px solid var(--ora);padding-left:12px}
.hdm-board time{font-size:11px;color:var(--mute)}
.hdm-board p{font-size:14px;margin-top:2px;line-height:1.4}
.hdm-badge{display:inline-flex;margin-top:-4px;border-radius:12px;transition:opacity .2s}
.hdm-badge:hover{opacity:.9}
.hdm-badge img{display:block;width:clamp(180px,56vw,230px);height:auto}
.hdm-jobs{width:100%;text-align:left;border-radius:14px;border:2px solid rgba(255,160,40,.55);background:linear-gradient(180deg,#1a1918,#101010);
  box-shadow:0 0 0 3px rgba(224,64,42,.22),0 0 20px rgba(255,120,20,.22),inset 0 0 16px rgba(0,0,0,.7);padding:12px clamp(10px,3vw,14px) 10px}
.hdm-jobs header{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;letter-spacing:.14em;color:var(--gold);margin-bottom:8px}
.hdm-jobs header span:last-child{color:var(--mute);letter-spacing:.08em}
.hdm-jobs ol{list-style:none;padding:0;display:grid;gap:6px}
.hdm-job{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:9px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.05)}
.hdm-job-n{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:12px;
  background:#3a332a;color:var(--mute)}
.hdm-job-t{flex:1;min-width:0;font-weight:700;font-size:clamp(13px,3.7vw,15px);text-transform:uppercase;letter-spacing:.02em}
.hdm-job-s{flex:none;font-size:9.5px;font-weight:800;letter-spacing:.12em;padding:3px 7px;border-radius:4px;color:var(--mute);border:1px solid rgba(255,255,255,.12)}
.hdm-job.is-done .hdm-job-n{background:linear-gradient(135deg,#ffd23c,#ff8a1f);color:#1b1208}
.hdm-job.is-done .hdm-job-t{color:var(--mute);text-decoration:line-through;text-decoration-color:rgba(255,160,40,.6)}
.hdm-job.is-done .hdm-job-s{color:#ffc83a;border-color:rgba(255,200,58,.45)}
.hdm-job.is-live{border-color:rgba(255,140,40,.55);background:linear-gradient(90deg,rgba(255,120,30,.14),rgba(255,120,30,.03))}
.hdm-job.is-live .hdm-job-n{background:transparent;color:#ffc83a;box-shadow:inset 0 0 0 2px #ff8a1f;animation:hdmPulse 1.6s ease-in-out infinite}
.hdm-job.is-live .hdm-job-s{color:#1b1208;background:linear-gradient(90deg,#ffd23c,#ff8a1f);border-color:transparent}
@keyframes hdmPulse{50%{box-shadow:inset 0 0 0 2px #ff8a1f,0 0 10px rgba(255,140,40,.8)}}
@media (prefers-reduced-motion:reduce){.hdm-logo,.hdm-card::before,.hdm-job.is-live .hdm-job-n{animation:none}}
`;
