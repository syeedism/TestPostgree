import { useEffect, useState } from "react";
import type React from "react";
import type { ClientUser, MaintenanceJob, SiteSettings } from "../types";
import MaintenanceGames from "./MaintenanceGames";
import { apiRequest } from "../lib/api";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const pad = (n: number) => String(n).padStart(2, "0");

/** Colour themes an admin can pick for the poster. Each is a set of CSS variables. */
export const MAINTENANCE_THEMES = {
  midnight: { label: "Midnight gold", bg: "#060a18", g1: "rgba(46,84,214,.34)", g2: "rgba(120,70,220,.22)", g3: "rgba(255,196,64,.14)", hex: "#7fa2ff",
    e1: "rgba(255,206,90,.9)", e2: "rgba(120,150,255,.45)", e3: "rgba(255,206,90,.5)", p1: "rgba(16,22,44,.9)", p2: "rgba(8,11,24,.94)",
    h1: "#fffbe8", h2: "#ffd75e", h3: "#e9a521", acc: "#ffd24a", acc2: "#5b8cff", acc3: "#9a7bff", ink: "#eef1ff", mute: "#97a0c2", line: "rgba(140,160,255,.18)", on: "#14100a" },
  ember: { label: "Ember", bg: "#0a0807", g1: "rgba(229,50,42,.30)", g2: "rgba(255,122,24,.26)", g3: "rgba(255,200,58,.16)", hex: "#ffb43c",
    e1: "rgba(229,50,42,.85)", e2: "rgba(255,138,31,.55)", e3: "rgba(255,200,58,.55)", p1: "rgba(28,23,20,.92)", p2: "rgba(14,12,11,.94)",
    h1: "#fff6d6", h2: "#ffd24a", h3: "#ff8a1f", acc: "#ffc83a", acc2: "#ff8a1f", acc3: "#e5322a", ink: "#f7efe1", mute: "#a99f8c", line: "rgba(255,190,90,.16)", on: "#1b1208" },
  emerald: { label: "Emerald", bg: "#04100c", g1: "rgba(16,170,110,.30)", g2: "rgba(20,120,140,.24)", g3: "rgba(255,206,90,.14)", hex: "#4fe0a8",
    e1: "rgba(60,230,160,.8)", e2: "rgba(255,206,90,.4)", e3: "rgba(60,230,160,.45)", p1: "rgba(12,30,24,.9)", p2: "rgba(6,16,13,.94)",
    h1: "#f4fff9", h2: "#ffe08a", h3: "#e3b23c", acc: "#ffd66b", acc2: "#2fd894", acc3: "#13a874", ink: "#ecfbf4", mute: "#8fb3a5", line: "rgba(80,230,170,.16)", on: "#0b1a12" },
  violet: { label: "Neon violet", bg: "#0b0616", g1: "rgba(190,50,255,.30)", g2: "rgba(255,60,160,.22)", g3: "rgba(90,120,255,.18)", hex: "#d58bff",
    e1: "rgba(255,90,200,.85)", e2: "rgba(170,90,255,.55)", e3: "rgba(110,150,255,.55)", p1: "rgba(26,14,42,.9)", p2: "rgba(12,7,22,.94)",
    h1: "#fff0ff", h2: "#ff9be6", h3: "#b06bff", acc: "#ff8ae0", acc2: "#b06bff", acc3: "#ff4fa8", ink: "#f6eeff", mute: "#a998c2", line: "rgba(200,140,255,.18)", on: "#1a0b24" },
} as const;
export type MaintenanceThemeId = keyof typeof MAINTENANCE_THEMES;

function themeVars(id: MaintenanceThemeId): Record<string, string> {
  const t = MAINTENANCE_THEMES[id];
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) if (k !== "label") out[`--${k}`] = v;
  return out;
}

const hexBg = (color: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="97" viewBox="0 0 56 97"><path d="M28 1 55 16.5v31L28 63 1 47.5v-31zM28 63v34M1 16.5 -27 1M55 16.5 83 1" fill="none" stroke="${color}" stroke-opacity=".1" stroke-width="1"/></svg>`,
  )}")`;

/** The site's own HourDrop logo (same file as the footer). */
const HOURDROP_LOGO = "/assets/aistudio/1797083378671_bf045f2e.jpg";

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

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function JobList({ jobs }: { jobs: MaintenanceJob[] }) {
  const current = jobs.findIndex((j) => !j.done);
  const doneCount = jobs.filter((j) => j.done).length;
  const pct = Math.round((doneCount / jobs.length) * 100);
  return (
    <section className="hdm-jobs" aria-label="Upgrade job list">
      <header>
        <h2>Job list</h2>
        <span>
          {doneCount} of {jobs.length} done
        </span>
      </header>
      <div className="hdm-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Upgrade progress">
        <span style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
      <ol>
        {jobs.map((j, i) => {
          const state = j.done ? "done" : i === current ? "live" : "todo";
          return (
            <li key={j.id} className={`hdm-job is-${state}`}>
              <span className="hdm-job-n">{j.done ? <Check /> : i + 1}</span>
              <span className="hdm-job-t">{j.text}</span>
              <span className="hdm-job-s">{state === "done" ? "Done" : state === "live" ? "In progress" : "Queued"}</span>
            </li>
          );
        })}
      </ol>
    </section>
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
  const themeId: MaintenanceThemeId =
    siteSettings.maintenanceTheme && siteSettings.maintenanceTheme in MAINTENANCE_THEMES ? siteSettings.maintenanceTheme : "ember";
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
  const units: [string, string][] = [
    [left === null ? "--" : pad(Math.floor(left / 3600)), "Hours"],
    [left === null ? "--" : pad(Math.floor((left % 3600) / 60)), "Minutes"],
    [left === null ? "--" : pad(left % 60), "Seconds"],
  ];

  // The player's own deposit and withdrawal totals, refreshed every minute while signed in.
  const [money, setMoney] = useState<{ depositedUsd: number; pendingWithdrawUsd: number; withdrawnUsd: number } | null>(null);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      setMoney(null);
      return;
    }
    let alive = true;
    const load = () =>
      apiRequest<{ depositedUsd: number; pendingWithdrawUsd: number; withdrawnUsd: number }>("/api/maintenance/my-totals")
        .then((m) => alive && setMoney(m))
        .catch(() => undefined);
    void load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [userId]);
  const usd = (n: number | undefined) => (typeof n === "number" ? `$${n.toFixed(2)}` : "…");

  const total = user ? (user.balances.USDT || 0) + (user.rainBalanceUsdt || 0) + (user.bonusBalanceUsdt || 0) : null;

  return (
    <div className="hdm hdm-overlay" data-theme={themeId} style={themeVars(themeId) as React.CSSProperties}>
      <style>{CSS}</style>
      <div className="hdm-bg" aria-hidden="true">
        <i className="g1" />
        <i className="g2" />
        <i className="g3" />
        <i className="hex" style={{ backgroundImage: hexBg(MAINTENANCE_THEMES[themeId].hex) }} />
        <i className="sweep" />
      </div>
      <main>
        <section className="hdm-card" aria-label="HourDrop maintenance">
          <div className="hdm-inner">
            <div className="hdm-hero">
            <div className="hdm-logo">
              <img src={HOURDROP_LOGO} alt="HourDrop" width={2048} height={2048} decoding="async" />
            </div>
            <p className="hdm-live">
              <i aria-hidden="true" />
              {statusText || "Upgrade in progress"}
            </p>
            <h1 className="hdm-title">{headline}</h1>
            {showBadge && <AegtBadge />}

            <div className="hdm-clock" role="timer" aria-label="Time until maintenance ends">
              {units.map(([val, label], i) => (
                <div className="hdm-unit" key={label}>
                  <b>{val}</b>
                  <small>{label}</small>
                  {i < 2 && <span className="hdm-sep" aria-hidden="true">:</span>}
                </div>
              ))}
            </div>
            <p className="hdm-when">
              {comebackAt ? (
                left === 0 ? (
                  "Almost ready. Refresh in a moment."
                ) : (
                  <>
                    Back online <strong>{fmt(comebackAt)}</strong>
                  </>
                )
              ) : (
                "The team hasn’t set a return time yet"
              )}
            </p>
            </div>

            <div className="hdm-side">
            {jobs.length > 0 && <JobList jobs={jobs} />}

            {progress !== null && (
              <div className="hdm-progress">
                <p>
                  <span>{statusText || "Progress"}</span>
                  <b>{progress}%</b>
                </p>
                <div className="hdm-bar">
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            {statusUpdate && (
              <div className="hdm-status" role="status" aria-live="polite">
                <span className="hdm-status-tag">Status update</span>
                <p key={statusUpdate.id}>{statusUpdate.text}</p>
                <time dateTime={statusUpdate.at}>{fmt(statusUpdate.at)}</time>
              </div>
            )}

            <div className="hdm-safe">
              <div className="hdm-safe-head">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5Zm-3 8V6a3 3 0 1 1 6 0v3H9Zm3 4a2 2 0 0 1 1 3.7V19h-2v-2.3A2 2 0 0 1 12 13Z" />
                </svg>
                <p>Your balance is safe</p>
              </div>
              {total === null ? (
                <div className="hdm-signin">
                  <span>Sign in to see it</span>
                  {onSignIn && (
                    <button type="button" onClick={onSignIn}>
                      Sign in
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <output className="hdm-amt">${total.toFixed(2)}</output>
                  <small>
                    Main ${(user!.balances.USDT || 0).toFixed(2)} · Rain ${(user!.rainBalanceUsdt || 0).toFixed(2)} · Bonus $
                    {(user!.bonusBalanceUsdt || 0).toFixed(2)}
                  </small>
                  <dl className="hdm-money">
                    <div>
                      <dt>Total deposited</dt>
                      <dd>{usd(money?.depositedUsd)}</dd>
                    </div>
                    <div>
                      <dt>Pending withdrawals</dt>
                      <dd className={money && money.pendingWithdrawUsd > 0 ? "is-pending" : undefined}>{usd(money?.pendingWithdrawUsd)}</dd>
                    </div>
                    <div>
                      <dt>Total withdrawn</dt>
                      <dd>{usd(money?.withdrawnUsd)}</dd>
                    </div>
                  </dl>
                </>
              )}
            </div>
            </div>
          </div>
        </section>

        <MaintenanceGames signedIn={Boolean(user)} onSignIn={onSignIn} />

        {updates.length > 0 && (
          <section className="hdm-board">
            <h2>Status board</h2>
            <ul>
              {updates.map((u) => (
                <li key={u.id}>
                  <time dateTime={u.at}>{fmt(u.at)}</time>
                  <p>{u.text}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

const CSS = `
.hdm{--gold:var(--acc);--ora:var(--acc2);--red:var(--acc3);--panel:var(--p1);
  font-family:"Figtree",ui-sans-serif,system-ui,sans-serif;color:var(--ink);background:var(--bg)}
.hdm *{box-sizing:border-box;margin:0}
.hdm.hdm-overlay{position:fixed;inset:0;z-index:60;overflow-y:auto;overscroll-behavior:contain;display:flex;justify-content:center;
  padding:calc(18px + env(safe-area-inset-top,0px)) 14px calc(28px + env(safe-area-inset-bottom,0px))}

/* background: warm glows from the logo's three colours over a faint hexagon grid */
.hdm-bg{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:0}
.hdm-bg i{position:absolute;display:block}
.hdm-bg .g1{width:70vmax;height:70vmax;left:-28vmax;top:-22vmax;border-radius:50%;background:radial-gradient(closest-side,var(--g1),transparent);animation:hdmDrift 18s ease-in-out infinite alternate}
.hdm-bg .g2{width:70vmax;height:70vmax;right:-30vmax;top:10vh;border-radius:50%;background:radial-gradient(closest-side,var(--g2),transparent);animation:hdmDrift 22s ease-in-out infinite alternate-reverse}
.hdm-bg .g3{width:80vmax;height:50vmax;left:10vmax;bottom:-30vmax;border-radius:50%;background:radial-gradient(closest-side,var(--g3),transparent)}
.hdm-bg .hex{inset:0;background-size:56px 97px;
  -webkit-mask-image:radial-gradient(120% 80% at 50% 30%,#000 20%,transparent 75%);mask-image:radial-gradient(120% 80% at 50% 30%,#000 20%,transparent 75%)}
.hdm-bg .sweep{top:-20%;bottom:-20%;width:30%;left:-40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.05),transparent);transform:skewX(-12deg);animation:hdmSweep 9s ease-in-out infinite}
.hdm-bg::after{content:"";position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 40%,transparent 55%,rgba(0,0,0,.75))}
@keyframes hdmDrift{to{transform:translate(6vmax,4vmax) scale(1.08)}}
@keyframes hdmSweep{0%{left:-40%}60%,100%{left:120%}}

.hdm main{position:relative;z-index:1;width:100%;max-width:520px;display:flex;flex-direction:column;gap:16px;margin:auto 0}

/* main card: glass panel with a thin red-orange-gold edge */
.hdm-card{position:relative;border-radius:26px;padding:1px;background:linear-gradient(160deg,var(--e1),var(--e2) 40%,transparent 62%,var(--e3));
  box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 60px var(--g3)}
.hdm-inner{position:relative;border-radius:25px;background:linear-gradient(180deg,var(--p1),var(--p2));-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px;padding:clamp(24px,6vw,36px) clamp(16px,5vw,32px) clamp(20px,5vw,30px);overflow:hidden}
.hdm-inner::before{content:"";position:absolute;left:50%;top:-140px;width:420px;height:280px;transform:translateX(-50%);background:radial-gradient(closest-side,var(--g3),transparent);pointer-events:none}

.hdm-logo{position:relative;width:clamp(104px,30vw,132px);aspect-ratio:1;border-radius:30px;overflow:hidden;
  box-shadow:0 0 0 1px var(--e3),0 14px 40px rgba(0,0,0,.6),0 0 46px var(--g1);animation:hdmFloat 6s ease-in-out infinite}
.hdm-logo img{display:block;width:100%;height:100%;object-fit:cover;transform:scale(1.42)}
.hdm-logo::after{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.16) 48%,transparent 60%);background-size:250% 100%;animation:hdmShine 5s ease-in-out infinite}
@keyframes hdmFloat{50%{transform:translateY(-5px)}}
@keyframes hdmShine{0%{background-position:150% 0}60%,100%{background-position:-60% 0}}

.hdm-live{display:inline-flex;align-items:center;gap:8px;margin-top:4px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--acc);
  padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--line)}
.hdm-live i{width:8px;height:8px;border-radius:50%;background:var(--acc2);animation:hdmPing 1.8s ease-out infinite}
@keyframes hdmPing{0%{box-shadow:0 0 0 0 var(--acc2)}70%,100%{box-shadow:0 0 0 9px transparent}}

.hdm-title{font-family:"Bricolage Grotesque","Figtree",ui-sans-serif,system-ui,sans-serif;font-weight:800;text-transform:uppercase;line-height:.95;letter-spacing:-.01em;
  font-size:clamp(40px,12vw,64px);background:linear-gradient(180deg,var(--h1) 0%,var(--h2) 45%,var(--h3) 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 6px 18px var(--g1));text-wrap:balance}

.hdm-badge{display:inline-flex;border-radius:12px;transition:transform .2s,opacity .2s}
.hdm-badge:hover{transform:translateY(-1px);opacity:.95}
.hdm-badge img{display:block;width:clamp(190px,58vw,236px);height:auto;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.45)}

.hdm-clock{width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(8px,2.6vw,14px);margin-top:6px}
.hdm-unit{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:clamp(12px,3.4vw,16px) 4px clamp(10px,3vw,13px);border-radius:16px;
  background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.015));border:1px solid var(--line);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 10px 24px rgba(0,0,0,.35)}
.hdm-unit b{font-family:"JetBrains Mono",ui-monospace,monospace;font-weight:700;font-size:clamp(34px,11vw,52px);line-height:1;font-variant-numeric:tabular-nums;
  background:linear-gradient(180deg,var(--h1),var(--h2) 55%,var(--h3));-webkit-background-clip:text;background-clip:text;color:transparent}
.hdm-unit small{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
.hdm-sep{position:absolute;right:calc(-1 * clamp(8px,2.6vw,14px) / 2);top:38%;transform:translate(50%,-50%);font:700 22px "JetBrains Mono",monospace;color:var(--acc);opacity:.6;animation:hdmBlink 1s steps(1) infinite}
@keyframes hdmBlink{50%{opacity:.25}}
.hdm-when{font-size:13.5px;color:var(--mute)}
.hdm-when strong{color:var(--gold);font-weight:700}

.hdm-jobs{width:100%;text-align:left;border-radius:18px;padding:16px clamp(12px,3.6vw,18px) 14px;background:rgba(0,0,0,.28);border:1px solid var(--line)}
.hdm-jobs header{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.hdm .hdm-jobs h2{font-family:"Bricolage Grotesque","Figtree",sans-serif;font-size:17px;font-weight:800;color:var(--ink);letter-spacing:0}
.hdm-jobs header span{font-size:12.5px;font-weight:700;color:var(--gold)}
.hdm-track{height:6px;border-radius:99px;background:rgba(255,255,255,.07);margin:10px 0 12px;overflow:hidden}
.hdm-track span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--red),var(--ora),var(--gold));box-shadow:0 0 10px var(--g1);transition:width .6s ease}
.hdm-jobs ol{list-style:none;padding:0;display:grid;gap:0;position:relative}
.hdm-job{position:relative;display:flex;align-items:center;gap:12px;padding:9px 0}
.hdm-job:not(:last-child)::before{content:"";position:absolute;left:14px;top:40px;bottom:-9px;width:2px;background:rgba(255,255,255,.08)}
.hdm-job.is-done:not(:last-child)::before{background:linear-gradient(180deg,var(--ora),transparent)}
.hdm-job-n{position:relative;z-index:1;flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:13px;
  background:var(--p2);color:var(--mute);border:1.5px solid rgba(255,255,255,.12)}
.hdm-job-n svg{width:16px;height:16px}
.hdm-job-t{flex:1;min-width:0;font-weight:700;font-size:clamp(14px,3.9vw,15.5px);line-height:1.25}
.hdm-job-s{flex:none;font-size:11px;font-weight:700;padding:4px 9px;border-radius:999px;color:var(--mute);background:rgba(255,255,255,.05)}
.hdm-job.is-done .hdm-job-n{background:linear-gradient(135deg,var(--h2),var(--h3));border-color:transparent;color:var(--on)}
.hdm-job.is-done .hdm-job-t{color:var(--mute)}
.hdm-job.is-done .hdm-job-s{color:var(--acc);background:rgba(255,255,255,.07)}
.hdm-job.is-live .hdm-job-n{color:var(--acc);border-color:var(--acc2);background:var(--p1);animation:hdmPulse 1.8s ease-in-out infinite}
.hdm-job.is-live .hdm-job-t{color:#fff}
.hdm-job.is-live .hdm-job-s{color:var(--on);background:linear-gradient(90deg,var(--h2),var(--h3))}
@keyframes hdmPulse{50%{box-shadow:0 0 0 5px var(--line),0 0 14px var(--acc2)}}

.hdm-progress{width:100%;text-align:left}
.hdm-progress p{display:flex;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;color:var(--acc);margin-bottom:8px}
.hdm-bar{height:10px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden}
.hdm-bar span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--red),var(--ora),var(--gold));box-shadow:0 0 12px var(--g1);transition:width .6s ease}

.hdm-status{width:100%;text-align:left;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid var(--line)}
.hdm-status-tag{display:inline-block;font-size:11px;font-weight:800;color:var(--on);background:linear-gradient(90deg,var(--h2),var(--h3));border-radius:6px;padding:2px 8px}
.hdm-status p{font-size:14.5px;line-height:1.4;margin-top:7px;color:var(--ink);animation:hdmIn .5s ease}
.hdm-status time{display:block;font-size:11.5px;color:var(--mute);margin-top:4px}
@keyframes hdmIn{from{opacity:0;transform:translateY(4px)}}

.hdm-safe{width:100%;padding:16px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.015));border:1px solid var(--line)}
.hdm-safe-head{display:flex;align-items:center;justify-content:center;gap:8px;color:var(--gold)}
.hdm-safe-head svg{width:18px;height:18px}
.hdm-safe-head p{font-size:15px;font-weight:800}
.hdm-amt{display:block;margin-top:6px;font-family:"Bricolage Grotesque","Figtree",sans-serif;font-weight:800;font-size:clamp(34px,10vw,48px);line-height:1.05;font-variant-numeric:tabular-nums;color:#fff}
.hdm-safe small{display:block;margin-top:6px;font-size:12.5px;color:var(--mute);font-variant-numeric:tabular-nums}
.hdm-money{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:14px}
.hdm-money div{padding:10px 6px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid var(--line)}
.hdm-money dt{font-size:11px;font-weight:700;color:var(--mute);line-height:1.2}
.hdm-money dd{margin:4px 0 0;font-family:"Bricolage Grotesque","Figtree",sans-serif;font-weight:800;font-size:clamp(15px,4.4vw,18px);color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.hdm-money dd.is-pending{color:var(--acc)}
.hdm-signin{display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:8px;font-size:15px;color:var(--mute)}
.hdm-signin button{min-height:44px;background:linear-gradient(90deg,var(--h2),var(--h3));color:var(--on);border:0;border-radius:999px;padding:0 30px;font:800 15px "Figtree",sans-serif;cursor:pointer;box-shadow:0 8px 20px var(--g1)}

.hdm-board{border-radius:20px;padding:16px;background:var(--panel);border:1px solid var(--line);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.hdm-board>h2{font-size:15px;font-weight:800;color:var(--gold);margin-bottom:10px}
.hdm-board ul{list-style:none;padding:0;display:grid;gap:12px}
.hdm-board li{border-left:2px solid var(--ora);padding-left:12px}
.hdm-board time{font-size:11.5px;color:var(--mute)}
.hdm-board p{font-size:14px;margin-top:2px;line-height:1.4}

.hdm-hero,.hdm-side{position:relative;width:100%;display:flex;flex-direction:column;align-items:center;gap:14px}
@media (min-width:900px){.hdm.hdm-overlay{padding-top:40px;padding-bottom:40px}}
@media (min-width:1000px){
  .hdm main{max-width:1060px}
  .hdm main>section:not(.hdm-card){width:100%;max-width:560px;align-self:center}
  .hdm-inner{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);align-items:center;gap:40px;padding:44px 44px 40px}
  .hdm-side{gap:16px}
}
@media (prefers-reduced-motion:reduce){.hdm-bg i,.hdm-logo,.hdm-logo::after,.hdm-live i,.hdm-sep,.hdm-job.is-live .hdm-job-n{animation:none}}
`;
