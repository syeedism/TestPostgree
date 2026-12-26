import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";

interface Summary {
  points: number;
  earnedUsd: number;
  maxUsd: number;
  done: boolean;
  wagerMultiplier: number;
  cooldownMs: number;
  odds: { points: number; percent: number }[];
}
type Play = Summary & { won: number; paidUsd: number; correct?: number };
interface Question { question: string; choices: string[]; points: number; streak: number }
type Game = "quiz" | "wheel" | "treasure" | "scratch";

const GAMES: [Game, string, string][] = [
  ["quiz", "🧠", "Quiz"],
  ["wheel", "🎡", "Wheel"],
  ["treasure", "💎", "Treasure"],
  ["scratch", "🎟", "Scratch"],
];
const SLICES = [0, 5, 1, 25, 2, 10, 3, 50];
const COLORS = ["#e0402a", "#ff8a1f", "#7a2bd6", "#ffd23c", "#1f8fd6", "#e0407a", "#1fae6a", "#f5b301"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Send = (body?: Record<string, unknown>) => Promise<Play | null>;
interface Props { send: Send; finish: (r: Play) => void; locked: boolean }

function Quiz({ send, finish, locked }: Props) {
  const [q, setQ] = useState<Question | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState<number | null>(null);

  const next = useCallback(() => {
    setPicked(null);
    setCorrect(null);
    apiRequest<Question>("/api/maintenance/games/quiz").then(setQ).catch(() => setQ(null));
  }, []);
  useEffect(next, [next]);

  const answer = async (i: number) => {
    if (locked || picked !== null) return;
    setPicked(i);
    const r = await send({ answer: i });
    if (!r) return next();
    setCorrect(r.correct ?? null);
    finish(r);
    await sleep(Math.max(2200, r.cooldownMs));
    if (!r.done) next();
  };

  if (!q) return <p className="hdg-lead">Loading a question…</p>;
  return (
    <div className="hdg-quiz">
      <span className="hdg-chip">{q.streak > 0 ? `🔥 ${q.streak} in a row · ` : ""}Right answer = {q.points} points</span>
      <p className="hdg-q">{q.question}</p>
      {q.choices.map((c, i) => {
        const state = correct === null ? (picked === i ? "wait" : "") : i === correct ? "good" : picked === i ? "bad" : "";
        return (
          <button key={c} type="button" className={`hdg-answer ${state}`} disabled={locked || picked !== null} onClick={() => void answer(i)}>
            <b>{"ABCD"[i]}</b>
            {c}
          </button>
        );
      })}
    </div>
  );
}

function Wheel({ send, finish, locked }: Props) {
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);

  const spin = async () => {
    if (locked || spinning) return;
    setSpinning(true);
    const r = await send();
    if (r) {
      // Land the slice with this many points under the pointer.
      const at = SLICES.indexOf(r.won) * 45 + 22.5;
      setAngle((a) => a - (a % 360) + 360 * 5 + (360 - at));
      await sleep(3300);
      finish(r);
    }
    setSpinning(false);
  };

  return (
    <div className="hdg-stage">
      <div className="hdg-wheelbox">
        <i className="hdg-pointer" />
        <svg viewBox="-105 -105 210 210" style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true">
          {SLICES.map((points, i) => {
            const p = (deg: number) => `${(100 * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(-100 * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
            return (
              <g key={points}>
                <path d={`M0 0 L${p(i * 45)} A100 100 0 0 1 ${p((i + 1) * 45)} Z`} fill={COLORS[i]} stroke="#1b1208" strokeWidth="2" />
                <text transform={`rotate(${i * 45 + 22.5}) translate(0 -68)`} textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" stroke="#1b1208" strokeWidth="3" paintOrder="stroke">
                  {points}
                </text>
              </g>
            );
          })}
          <circle r="100" fill="none" stroke="#ffc83a" strokeWidth="6" />
          {SLICES.map((points, i) => (
            <circle key={points} cx={100 * Math.sin((i * Math.PI) / 4)} cy={-100 * Math.cos((i * Math.PI) / 4)} r="3.5" fill="#fff6c8" />
          ))}
        </svg>
        <button type="button" className="hdg-hub" disabled={locked || spinning} onClick={() => void spin()}>SPIN</button>
      </div>
      <small className="hdg-lead">Slices are not to scale. Real chances are listed below.</small>
    </div>
  );
}

function Treasure({ send, finish, locked }: Props) {
  const [tile, setTile] = useState<number | null>(null);
  const [won, setWon] = useState<number | null>(null);

  const dig = async (i: number) => {
    if (locked || tile !== null) return;
    setTile(i);
    const [r] = await Promise.all([send(), sleep(700)]);
    if (r) {
      setWon(r.won);
      finish(r);
      await sleep(Math.max(1600, r.cooldownMs));
    }
    setTile(null);
    setWon(null);
  };

  return (
    <div className="hdg-stage">
      <div className="hdg-grid">
        {Array.from({ length: 12 }, (_, i) => (
          <button key={i} type="button" aria-label={`Dig tile ${i + 1}`} disabled={locked || tile !== null} onClick={() => void dig(i)} className={tile === i ? (won === null ? "digging" : won ? "found" : "empty") : ""}>
            {tile === i && won !== null ? (won ? <>💎<b>+{won}</b></> : "🪨") : "❓"}
          </button>
        ))}
      </div>
      <small className="hdg-lead">Pick a tile and dig for gems.</small>
    </div>
  );
}

function Scratch({ send, finish, locked }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<Play | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [card, setCard] = useState(0);
  const asked = useRef(false);
  const down = useRef(false);
  const moves = useRef(0);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "source-over";
    const g = ctx.createLinearGradient(0, 0, 260, 130);
    g.addColorStop(0, "#8d877b");
    g.addColorStop(0.5, "#d9d3c4");
    g.addColorStop(1, "#8d877b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 260, 130);
    ctx.fillStyle = "#3a352b";
    ctx.font = "800 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("SCRATCH HERE", 130, 72);
  }, [card]);

  const reveal = (r: Play) => {
    setRevealed(true);
    finish(r);
  };

  const start = async () => {
    if (asked.current || locked) return;
    asked.current = true;
    const r = await send();
    if (r) setResult(r);
    else asked.current = false;
  };

  const rub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvas.current?.getContext("2d");
    if (!down.current || !ctx || !result || revealed) return;
    const box = e.currentTarget.getBoundingClientRect();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(((e.clientX - box.left) * 260) / box.width, ((e.clientY - box.top) * 130) / box.height, 22, 0, Math.PI * 2);
    ctx.fill();
    if (++moves.current > 22) reveal(result);
  };

  const again = () => {
    asked.current = false;
    moves.current = 0;
    setResult(null);
    setRevealed(false);
    setCard((c) => c + 1);
  };

  return (
    <div className="hdg-stage">
      <div className="hdg-ticket">
        <div className="hdg-prize">{result ? (result.won ? `🏆 +${result.won} points` : "No luck this time") : ""}</div>
        <canvas
          key={card}
          ref={canvas}
          width={260}
          height={130}
          tabIndex={0}
          aria-label="Scratch card"
          className={revealed ? "gone" : ""}
          onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); void start(); }}
          onPointerMove={rub}
          onPointerUp={() => { down.current = false; }}
          onKeyDown={(e) => { if (e.key === "Enter") { if (result && !revealed) reveal(result); else void start(); } }}
        />
      </div>
      {revealed ? <button type="button" className="hdg-go" disabled={locked} onClick={again}>New card</button> : <small className="hdg-lead">Rub the card with your finger.</small>}
    </div>
  );
}

/** Free games on the maintenance screen. The server decides every result; these only show it. */
export default function MaintenanceGames({ signedIn, onSignIn }: { signedIn: boolean; onSignIn?: () => void }) {
  const [info, setInfo] = useState<Summary | null>(null);
  const [game, setGame] = useState<Game>("quiz");
  const [cooling, setCooling] = useState(false);
  const [win, setWin] = useState<{ points: number; key: number } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!signedIn) return setInfo(null);
    apiRequest<Summary>("/api/maintenance/games").then(setInfo).catch(() => setNote("Games could not load. Refresh to try again."));
  }, [signedIn]);

  const send: Send = async (body = {}) => {
    setNote("");
    setWin(null);
    try {
      const r = await apiRequest<Play>("/api/maintenance/games/play", { method: "POST", body: JSON.stringify(body) });
      setCooling(true);
      setTimeout(() => setCooling(false), r.cooldownMs);
      return r;
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not play.");
      return null;
    }
  };

  /** Called once the animation has shown the result. */
  const finish = (r: Play) => {
    setInfo(r);
    if (r.won) setWin({ points: r.won, key: Date.now() });
    if (r.paidUsd > 0) setNote(`🎉 $${r.paidUsd.toFixed(2)} added to your Bonus Wallet!`);
  };

  const props: Props = { send, finish, locked: cooling || Boolean(info?.done) };

  return (
    <section className="hdm-board hdg" aria-label="Free games">
      <style>{CSS}</style>
      {win && (
        <div className="hdg-party" key={win.key} aria-live="polite">
          {Array.from({ length: win.points >= 5 ? 36 : 14 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 8], animationDelay: `${(i % 7) * 0.07}s` }} />
          ))}
          <b>+{win.points}</b>
        </div>
      )}
      <h2>Play & win while you wait</h2>
      <p className="hdg-lead">Free to play. 1,000 points = $1 bonus, up to $10. Bonus needs 20x wagering before withdrawal.</p>

      {!signedIn ? (
        <button type="button" className="hdg-go" onClick={onSignIn}>Sign in or sign up to play</button>
      ) : (
        <>
          {info && (
            <div className="hdg-score">
              <span>⭐ <strong>{info.points.toLocaleString()}</strong> points</span>
              <span>💰 <strong>${info.earnedUsd.toFixed(2)}</strong> / ${info.maxUsd}</span>
              <div className="hdm-bar"><span style={{ width: `${Math.min(100, (info.earnedUsd / info.maxUsd) * 100)}%` }} /></div>
              <small>{100 - (info.points % 100)} points to your next $0.10</small>
            </div>
          )}
          <div className="hdg-tabs">
            {GAMES.map(([id, icon, label]) => (
              <button key={id} type="button" aria-pressed={game === id} onClick={() => setGame(id)}>
                <span>{icon}</span>
                {label}
              </button>
            ))}
          </div>
          {info?.done ? (
            <p className="hdg-note">🏆 You earned the maximum. Thank you for playing!</p>
          ) : game === "quiz" ? (
            <Quiz {...props} />
          ) : game === "wheel" ? (
            <Wheel {...props} />
          ) : game === "treasure" ? (
            <Treasure {...props} />
          ) : (
            <Scratch {...props} />
          )}
          {note && <p className="hdg-note" role="status">{note}</p>}
          {info && game !== "quiz" && <p className="hdg-odds">Chances: {info.odds.map((o) => `${o.points} pts ${o.percent}%`).join(" · ")}</p>}
        </>
      )}
    </section>
  );
}

const CSS = `
.hdg{position:relative;overflow:hidden;text-align:center;display:flex;flex-direction:column;gap:14px;border-color:rgba(255,200,58,.6)!important;
  background:radial-gradient(90% 40% at 50% 0,rgba(255,150,30,.22),transparent 70%),linear-gradient(170deg,#211a2c,#141218 70%)!important;box-shadow:0 0 30px rgba(255,120,20,.2)}
.hdm .hdg h2{margin:0;font-size:18px;color:#ffd23c}
.hdg-lead,.hdg-odds{font-size:12px;color:var(--mute)}
.hdg-odds{font-size:10px}
.hdg button{font:700 14px inherit;cursor:pointer;color:var(--ink);background:#262131;border:1px solid rgba(255,190,70,.35);border-radius:12px;padding:10px 12px}
.hdg button:disabled{cursor:default}
.hdg button.hdg-go{background:linear-gradient(90deg,#ffd23c,#ff8a1f);color:#1b1208;border:0;border-radius:999px;padding:11px 26px;align-self:center}
.hdg-score{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:14px;background:rgba(0,0,0,.35);border-radius:14px;padding:12px}
.hdg-score strong{color:#ffd23c;font-size:18px}
.hdg-score .hdm-bar,.hdg-score small{grid-column:1/-1}
.hdg-score small{font-size:11px;color:var(--mute)}
.hdg-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.hdg .hdg-tabs button{display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;padding:9px 2px}
.hdg .hdg-tabs button span{font-size:24px}
.hdg .hdg-tabs button[aria-pressed="true"]{background:linear-gradient(160deg,#ffd23c,#ff8a1f);color:#1b1208;border-color:transparent;transform:translateY(-2px);box-shadow:0 6px 16px rgba(255,140,30,.45)}
.hdg-stage{display:flex;flex-direction:column;align-items:center;gap:12px}
.hdg-quiz{display:flex;flex-direction:column;gap:9px}
.hdg-chip{align-self:center;font-size:11px;font-weight:800;color:#1b1208;background:#ffd23c;border-radius:999px;padding:3px 10px}
.hdg-q{font-size:17px;font-weight:700;line-height:1.35;min-height:46px}
.hdg .hdg-answer{display:flex;align-items:center;gap:10px;text-align:left;transition:transform .15s,background .2s}
.hdg .hdg-answer:not(:disabled):hover{transform:scale(1.02)}
.hdg-answer b{flex:none;width:26px;height:26px;border-radius:8px;background:rgba(255,200,58,.18);color:#ffd23c;display:grid;place-items:center}
.hdg .hdg-answer.wait{border-color:#ffd23c}
.hdg .hdg-answer.good{background:#14633c;border-color:#35d07f}
.hdg .hdg-answer.bad{background:#6d1f1f;border-color:#ff5a3c;animation:hdgNo .35s}
@keyframes hdgNo{25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
.hdg-wheelbox{position:relative;width:250px;height:250px}
.hdg-wheelbox svg{width:100%;height:100%;transition:transform 3.2s cubic-bezier(.12,.7,.1,1);filter:drop-shadow(0 0 18px rgba(255,160,40,.55))}
.hdg-pointer{position:absolute;left:50%;top:-4px;z-index:1;margin-left:-12px;border:12px solid transparent;border-top:24px solid #fff;filter:drop-shadow(0 2px 3px #000)}
.hdg .hdg-hub{position:absolute;left:50%;top:50%;width:68px;height:68px;margin:-34px;padding:0;border-radius:50%;border:4px solid #fff6c8;background:radial-gradient(circle at 35% 30%,#ffe98a,#ff8a1f);color:#1b1208;font-weight:900}
.hdg-grid{display:grid;grid-template-columns:repeat(4,64px);gap:9px}
.hdg .hdg-grid button{height:64px;padding:0;font-size:24px;border-radius:14px;background:linear-gradient(160deg,#4a3a78,#271f42);box-shadow:0 4px 0 #171229}
.hdg-grid button b{display:block;font-size:13px;color:#ffd23c}
.hdg .hdg-grid button.digging{animation:hdgNo .3s linear infinite}
.hdg .hdg-grid button.found{background:linear-gradient(160deg,#1fae6a,#0e5c3a);animation:hdgPop .4s}
.hdg .hdg-grid button.empty{background:#2b2b2b}
@keyframes hdgPop{50%{transform:scale(1.18)}}
.hdg-ticket{position:relative;width:260px;height:130px;border-radius:14px;overflow:hidden;border:3px solid #ffc83a;box-shadow:0 0 20px rgba(255,160,40,.4)}
.hdg-prize{position:absolute;inset:0;display:grid;place-items:center;font-size:22px;font-weight:900;color:#ffd23c;background:radial-gradient(circle,#4a3208,#1b1208)}
.hdg-ticket canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;transition:opacity .4s}
.hdg-ticket canvas.gone{opacity:0;pointer-events:none}
.hdg-note{font-size:14px;font-weight:700;color:#ffb62e}
.hdg-party{position:absolute;inset:0;pointer-events:none;z-index:3}
.hdg-party i{position:absolute;top:-12px;width:8px;height:14px;border-radius:2px;animation:hdgFall 1.5s ease-in forwards}
@keyframes hdgFall{to{transform:translateY(520px) rotate(540deg);opacity:0}}
.hdg-party b{position:absolute;left:0;right:0;top:38%;font-size:64px;font-weight:900;color:#ffd23c;text-shadow:0 3px 0 #8a3a0a,0 0 22px #ff8a1f;animation:hdgRise 1.4s ease-out forwards}
@keyframes hdgRise{0%{opacity:0;transform:scale(.4)}20%{opacity:1;transform:scale(1.15)}100%{opacity:0;transform:translateY(-60px)}}
@media (prefers-reduced-motion:reduce){.hdg-party i{display:none}.hdg-wheelbox svg{transition:none}.hdg button{animation:none!important}}
`;
