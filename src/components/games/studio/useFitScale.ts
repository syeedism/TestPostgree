import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Shrinks a block so it always fits the remaining stage height (no scrolling).
 * stageRef -> the flex-1 area; fitRef -> the content inside it.
 */
export function useFitScale() {
  const stageRef = useRef<HTMLElement | null>(null);
  const fitRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState({ s: 1, y: 0 });
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const content = fitRef.current;
    if (!stage || !content) return;
    const measure = () => {
      const h = stage.clientHeight;
      const nat = content.offsetHeight;
      if (!h || !nat) return;
      const s = Math.min(1, Math.max(0.4, (h - 8) / nat));
      const y = Math.max(0, (h - nat * s) / 2);
      setFit((f) => (Math.abs(f.s - s) < 0.005 && Math.abs(f.y - y) < 1 ? f : { s, y }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(content);
    return () => ro.disconnect();
  }, []);
  const style = {
    transform: `translateY(${fit.y}px) scale(${fit.s})`,
    transformOrigin: 'top center',
  } as const;
  return { stageRef, fitRef, style };
}
