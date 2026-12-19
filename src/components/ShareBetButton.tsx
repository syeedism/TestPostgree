import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Share2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface ShareBetButtonProps {
  betId: string;
  className?: string;
}

/** Shares one of the signed-in player's own bets into public chat. */
export function ShareBetButton({ betId, className = '' }: ShareBetButtonProps) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const reset = (ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), ms);
  };

  const share = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (state === 'busy' || state === 'done') return;
    setState('busy');
    setError('');
    try {
      await apiRequest('/api/chat/share-bet', { method: 'POST', body: JSON.stringify({ betId }) });
      setState('done');
      reset(2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share this bet.');
      setState('error');
      reset(4000);
    }
  };

  const title =
    state === 'done'
      ? 'Shared in chat'
      : state === 'error'
        ? error
        : state === 'busy'
          ? 'Sharing...'
          : 'Share this bet in chat';

  return (
    <button
      type="button"
      onClick={(e) => void share(e)}
      disabled={state === 'busy'}
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition-colors cursor-pointer shrink-0 ${
        state === 'done'
          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          : state === 'error'
            ? 'border-rose-500/50 bg-rose-500/10 text-rose-600 dark:text-rose-400'
            : 'border-stone-300 dark:border-white/15 text-stone-500 dark:text-stone-400 hover:text-amber-600 dark:hover:text-amber-300 hover:border-amber-500/50'
      } ${className}`}
    >
      {state === 'busy' ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : state === 'done' ? (
        <Check className="w-3 h-3" />
      ) : (
        <Share2 className="w-3 h-3" />
      )}
    </button>
  );
}
