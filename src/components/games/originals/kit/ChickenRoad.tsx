import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { ChickenSpriteSvg } from './PlayingCardView';

interface Props {
  step: number;
  lanes: number;
  /** Multiplier shown on lane n (1-based). */
  multFor: (lane: number) => number;
  lost: boolean;
  cashed: boolean;
}

const LANE_W = 66;
const VIEW_LANES = 6;

const CSS = `
.ck-stage{position:relative;height:190px;border-radius:20px;overflow:hidden;background:#0f0c09;border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 30px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4)}
.ck-stage.ck-hit{animation:ck-shake .5s both}
.ck-track{position:absolute;top:0;bottom:0;left:0;transition:transform .42s cubic-bezier(.3,.8,.25,1)}
.ck-lane{position:absolute;top:0;bottom:0;width:${LANE_W}px;background:linear-gradient(180deg,#2c2a28,#1d1b19);border-right:2px dashed rgba(255,230,160,.22);overflow:hidden}
.ck-lane.ck-done{background:linear-gradient(180deg,#14301f,#0d1d14);border-right-color:rgba(75,227,154,.3)}
.ck-lane.ck-next{background:linear-gradient(180deg,#4a3817,#2a200d);box-shadow:inset 0 0 22px rgba(229,169,60,.45)}
.ck-curb{position:absolute;top:0;bottom:0;width:${LANE_W}px;background:repeating-linear-gradient(0deg,#3d6b3a 0 18px,#2f5a2e 18px 36px)}
.ck-finish{position:absolute;top:0;bottom:0;width:${LANE_W}px;background:repeating-conic-gradient(#EEF0FA 0 25%,#111 0 50%) 0 0/22px 22px;box-shadow:0 0 24px rgba(248,217,139,.5)}
.ck-mult{position:absolute;top:8px;left:0;right:0;text-align:center;font:800 11px ui-monospace,monospace;color:rgba(244,240,232,.55)}
.ck-lane.ck-next .ck-mult{color:#F8D98B;text-shadow:0 0 8px rgba(248,217,139,.8)}
.ck-lane.ck-done .ck-mult{color:#6ff0b4}
.ck-car{position:absolute;left:50%;width:30px;height:54px;margin-left:-15px;border-radius:9px;box-shadow:0 4px 8px rgba(0,0,0,.6);animation:ck-drive linear infinite}
.ck-car::before{content:"";position:absolute;left:4px;right:4px;top:12px;height:14px;border-radius:4px;background:rgba(170,220,255,.75)}
.ck-car::after{content:"";position:absolute;left:3px;right:3px;bottom:3px;height:4px;border-radius:2px;background:#ffe9a0;box-shadow:0 0 6px #ffd060}
.ck-chicken{position:absolute;bottom:30px;width:56px;height:56px;margin-left:-28px;z-index:5;transition:left .42s cubic-bezier(.3,.8,.25,1)}
.ck-hop{animation:ck-hop .42s cubic-bezier(.2,.9,.3,1) both}
.ck-crash{position:absolute;left:50%;width:34px;height:58px;margin-left:-17px;border-radius:9px;background:#e5483a;z-index:6;animation:ck-slam .28s cubic-bezier(.5,0,1,.6) both;box-shadow:0 6px 14px rgba(0,0,0,.7)}
.ck-feather{position:absolute;width:6px;height:10px;border-radius:50%;background:#fff6e0;animation:ck-feather .9s ease-out both;z-index:7}
@keyframes ck-drive{from{top:-70px}to{top:200px}}
@keyframes ck-hop{0%{transform:translateY(0) scale(1,1)}35%{transform:translateY(-30px) scale(.95,1.08)}70%{transform:translateY(0) scale(1.1,.9)}100%{transform:translateY(0) scale(1)}}
@keyframes ck-slam{from{top:-70px}to{top:var(--ty)}}
@keyframes ck-feather{from{transform:translate(0,0) rotate(0);opacity:1}to{transform:translate(var(--dx),var(--dy)) rotate(260deg);opacity:0}}
@keyframes ck-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.ck-car,.ck-hop,.ck-crash,.ck-feather,.ck-stage.ck-hit{animation:none!important}.ck-track,.ck-chicken{transition:none!important}}
`;

const COLORS = ['#e5483a', '#3b82f6', '#f4c24d', '#a855f7', '#10b981', '#f97316'];
const FEATHERS = Array.from({ length: 9 }, (_, i) => {
  const a = (i / 9) * Math.PI * 2;
  return { dx: Math.round(Math.cos(a) * 60), dy: Math.round(Math.sin(a) * 50 - 20) };
});

/** Premium Chicken: the road scrolls as the chicken hops lane to lane; a car slams in when it is caught. Visual only. */
export function ChickenRoad({ step, lanes, multFor, lost, cashed }: Props) {
  const prev = useRef(step);
  const honked = useRef(false);
  useEffect(() => {
    if (step > prev.current && !lost) soundFX.pawnHop(step);
    prev.current = step;
  }, [step, lost]);
  useEffect(() => {
    if (lost && !honked.current) {
      honked.current = true;
      soundFX.honk();
    }
    if (!lost) honked.current = false;
  }, [lost]);

  // Chicken stands near the left third; the track scrolls so lane `step` is under it.
  const chickenX = LANE_W * 1.5;
  const offset = Math.max(0, step * LANE_W - LANE_W * 0.5);
  const from = Math.max(1, step - 1);
  const to = Math.min(lanes, step + VIEW_LANES);

  return (
    <div className={`ck-stage ${lost ? 'ck-hit' : ''}`}>
      <style>{CSS}</style>
      <div className="ck-track" style={{ width: (lanes + 2) * LANE_W, transform: `translateX(${-offset}px)` }}>
        <div className="ck-curb" style={{ left: 0 }} />
        {Array.from({ length: to - from + 1 }, (_, k) => from + k).map((n) => {
          const done = n <= step;
          const next = n === step + 1 && !lost && !cashed;
          return (
            <div key={n} className={`ck-lane ${done ? 'ck-done' : ''} ${next ? 'ck-next' : ''}`} style={{ left: n * LANE_W }}>
              <div className="ck-mult">{multFor(n).toFixed(2)}x</div>
              {!done &&
                [0, 1].map((c) => (
                  <span
                    key={c}
                    className="ck-car"
                    style={{
                      background: COLORS[(n * 3 + c * 2) % COLORS.length],
                      animationDuration: `${1.5 + ((n * 7 + c * 3) % 9) * 0.22}s`,
                      animationDelay: `${-((n * 13 + c * 5) % 10) * 0.3}s`,
                      opacity: next ? 0.45 : 0.95,
                    }}
                  />
                ))}
            </div>
          );
        })}
        {to >= lanes && <div className="ck-finish" style={{ left: (lanes + 1) * LANE_W }} />}
      </div>
      <div className="ck-chicken" style={{ left: chickenX + (step === 0 ? 0 : 0) }}>
        <div key={step} className={lost ? '' : 'ck-hop'}>
          <ChickenSpriteSvg className="w-14 h-14" hit={lost} />
        </div>
      </div>
      {lost && (
        <>
          <span className="ck-crash" style={{ left: chickenX, ['--ty' as never]: '98px' }} />
          {FEATHERS.map((f, i) => (
            <span key={i} className="ck-feather" style={{ left: chickenX, top: 110, ['--dx' as never]: `${f.dx}px`, ['--dy' as never]: `${f.dy}px`, animationDelay: '.25s' }} />
          ))}
        </>
      )}
      {cashed && <div className="absolute inset-x-0 top-2 text-center text-[11px] font-black tracking-widest text-emerald-300">SAFE ON THE OTHER SIDE</div>}
    </div>
  );
}
