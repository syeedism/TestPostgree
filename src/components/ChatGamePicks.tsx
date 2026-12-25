/** The pick-one chat games added later: one stage per game, same buttons and result for all. */
export type PickGame =
  | 'horse' | 'cups' | 'rps' | 'cards' | 'balloon' | 'door' | 'lights' | 'fishing' | 'gem' | 'balls';

interface Look {
  labels: string[];
  cols: number;
  /** What a choice shows before the draw, for the winner, and for the rest. */
  idle: string[] | string;
  win: string;
  lose: string;
  idleAnim?: string;
  revealAnim?: string;
}

const n = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));

const LOOKS: Record<PickGame, Look> = {
  horse: { labels: n(4), cols: 1, idle: '🏇', win: '🏆', lose: '🏇' },
  cups: { labels: ['A', 'B', 'C'], cols: 3, idle: '🥤', win: '⚪', lose: '🥤', idleAnim: 'cg-swap 1.6s ease-in-out infinite' },
  rps: { labels: ['Rock', 'Paper', 'Scissors'], cols: 3, idle: ['✊', '✋', '✌️'], win: '🏆', lose: '❌' },
  cards: { labels: ['Spade', 'Heart', 'Diamond', 'Club'], cols: 4, idle: '🂠', win: '⭐', lose: '▫️', revealAnim: 'cg-card .7s ease-out both' },
  balloon: { labels: n(5), cols: 5, idle: '🎈', win: '🎁', lose: '💨', idleAnim: 'cg-float 2s ease-in-out infinite' },
  door: { labels: n(3), cols: 3, idle: '🚪', win: '🎁', lose: '🕸️', idleAnim: 'cg-shake 2.4s ease-in-out infinite' },
  lights: { labels: ['Red', 'Blue', 'Green', 'Yellow'], cols: 4, idle: ['🔴', '🔵', '🟢', '🟡'], win: '🌟', lose: '⚫', idleAnim: 'cg-blink 1.2s linear infinite' },
  fishing: { labels: n(5), cols: 5, idle: '🌊', win: '🐟', lose: '🥾', idleAnim: 'cg-bob 1s ease-in-out infinite' },
  gem: { labels: n(9), cols: 3, idle: '🟫', win: '💎', lose: '🪨' },
  balls: { labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], cols: 5, idle: '🔮', win: '🎉', lose: '▫️', idleAnim: 'cg-bob .5s ease-in-out infinite' },
};

const CSS = `
@keyframes cg-swap{0%,100%{transform:translateX(0)}25%{transform:translateX(14px)}75%{transform:translateX(-14px)}}
@keyframes cg-float{0%,100%{transform:translateY(3px) rotate(-6deg)}50%{transform:translateY(-6px) rotate(6deg)}}
@keyframes cg-blink{0%,100%{opacity:.35;transform:scale(.85)}25%{opacity:1;transform:scale(1.15)}50%{opacity:.35;transform:scale(.85)}}
@keyframes cg-card{from{transform:rotateY(180deg)}to{transform:rotateY(0)}}
@keyframes cg-out{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}
`;

/** What the house "throws" in rock paper scissors: the hand the winning pick beats. */
const BEATEN = ['✌️', '✊', '✋'];
const SUITS = ['♠️', '♥️', '♦️', '♣️'];

export default function ChatGamePicks({
  game,
  target,
  played,
  open,
  canPick,
  mine,
  count,
  onPick,
}: {
  game: PickGame;
  /** Winning choice once drawn, else -1. */
  target: number;
  played: boolean;
  open: boolean;
  canPick: boolean;
  mine: number | undefined;
  count: (option: number) => number;
  onPick: (option: number) => void;
}) {
  const look = LOOKS[game];
  const revealed = target >= 0;
  const ring = (i: number) =>
    `${mine === i ? 'ring-2 ring-emerald-400' : ''} ${revealed && target !== i ? 'opacity-40' : revealed ? 'ring-2 ring-amber-400' : ''}`;
  const idle = (i: number) => (Array.isArray(look.idle) ? look.idle[i] : look.idle);
  // Choices open one after another and the winner last, so there is something to watch.
  const delay = (i: number) => (target === i ? 1.6 : (i % look.labels.length) * 0.12);

  if (game === 'horse') {
    return (
      <div className="space-y-1">
        <style>{CSS}</style>
        {look.labels.map((label, i) => (
          <button key={label} type="button" disabled={!canPick} onClick={() => onPick(i)}
            className={`relative block w-full h-8 rounded-lg bg-amber-950/60 overflow-hidden text-left ${mine === i ? 'ring-2 ring-emerald-400' : ''}`}>
            <span className="absolute left-1.5 top-2 text-[10px] font-bold text-slate-400">{label}</span>
            <span className="absolute right-2 top-1.5 text-sm">{revealed && played && target === i ? '🏆' : '🏁'}</span>
            <span className="absolute top-0.5" style={{
              left: revealed && played ? (target === i ? '78%' : `${40 + ((i * 19) % 28)}%`) : '8%',
              transition: `left ${target === i ? 3.4 : 3.7 + i * 0.2}s cubic-bezier(.5,.1,.3,1)`,
            }}>
              <span className="inline-block text-lg" style={{ animation: open || revealed ? 'cg-bob .35s ease-in-out infinite' : undefined, animationDelay: `${i * 0.09}s` }}>
                <span className="inline-block -scale-x-100">🏇</span>
              </span>
            </span>
            <span className="absolute right-8 top-2 text-[10px] font-bold text-slate-300">{count(i)}</span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <style>{CSS}</style>
      {(game === 'rps' || game === 'cards' || game === 'balls') && (
        <div className="h-14 flex items-center justify-center" style={{ perspective: 400 }}>
          <span className="text-4xl inline-block" key={target}
            style={{ animation: revealed ? 'cg-out .6s 1s ease-out both' : open ? 'cg-shake 1.2s ease-in-out infinite' : undefined }}>
            {!revealed ? (game === 'rps' ? '🤖' : game === 'cards' ? '🂠' : '🎰')
              : game === 'rps' ? BEATEN[target]
              : game === 'cards' ? SUITS[target]
              : <span className="w-12 h-12 rounded-full bg-amber-400 text-slate-900 text-2xl font-black flex items-center justify-center">{target}</span>}
          </span>
        </div>
      )}
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${look.cols}, minmax(0, 1fr))` }}>
        {look.labels.map((label, i) => (
          <button key={label} type="button" disabled={!canPick} onClick={() => onPick(i)}
            className={`py-1.5 rounded-lg bg-slate-800 flex flex-col items-center overflow-hidden transition-opacity duration-500 ${ring(i)}`}
            style={{ transitionDelay: revealed ? '1.6s' : '0s' }}>
            <span key={revealed ? 'out' : 'in'} className="text-2xl leading-8 inline-block" style={{
              animation: revealed ? `${look.revealAnim || 'cg-out .5s ease-out both'}` : open ? look.idleAnim : undefined,
              animationDelay: revealed ? `${delay(i)}s` : `${i * 0.18}s`,
            }}>
              {game === 'rps' && !(revealed && target === i) ? idle(i) : revealed ? (target === i ? look.win : look.lose) : idle(i)}
            </span>
            <span className="text-[10px] text-slate-400">
              {game === 'balls' || game === 'gem' ? '' : `${label} · `}{game === 'balls' ? <b className="text-white">{label} </b> : null}{count(i)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
