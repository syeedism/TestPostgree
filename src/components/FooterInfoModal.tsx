import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';

import termsOfService from '../content/policies/terms_of_service.txt?raw';
import privacyPolicy from '../content/policies/privacy_policy.txt?raw';
import cookiePolicy from '../content/policies/cookie_policy.txt?raw';
import amlPolicy from '../content/policies/aml_policy.txt?raw';
import responsibleGaming from '../content/policies/responsible_gaming.txt?raw';
import helpCenter from '../content/policies/help_center.txt?raw';
import liveSupport from '../content/policies/live_support.txt?raw';
import provablyFair from '../content/policies/provably_fair.txt?raw';
import safezone from '../content/policies/safezone.txt?raw';
import blog from '../content/policies/blog.txt?raw';

export type FooterPageKey =
  | 'terms'
  | 'privacy'
  | 'cookies'
  | 'aml'
  | 'responsible'
  | 'help'
  | 'support'
  | 'fair'
  | 'safezone'
  | 'blog';

const PAGES: Record<FooterPageKey, string> = {
  terms: termsOfService,
  privacy: privacyPolicy,
  cookies: cookiePolicy,
  aml: amlPolicy,
  responsible: responsibleGaming,
  help: helpCenter,
  support: liveSupport,
  fair: provablyFair,
  safezone,
  blog,
};

type Block =
  | { type: 'heading'; text: string }
  | { type: 'para'; text: string }
  | { type: 'list'; items: string[] };

function parsePage(raw: string): { title: string; blocks: Block[] } {
  const lines = raw.replace(/\r/g, '').split('\n');
  const title = (lines[0] || '').replace(/^HOURDROP\.ONLINE\s*—\s*/i, '').trim();
  const blocks: Block[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (list) blocks.push({ type: 'list', items: list });
    list = null;
  };
  for (const line of lines.slice(1)) {
    const t = line.trim();
    if (!t || /^=+$/.test(t)) {
      flush();
      continue;
    }
    if (t.startsWith('- ')) {
      list = list ?? [];
      list.push(t.slice(2));
      continue;
    }
    flush();
    const isHeading = t.length < 48 && !/[.:]$/.test(t) && !t.includes('. ');
    blocks.push(isHeading ? { type: 'heading', text: t } : { type: 'para', text: t });
  }
  flush();
  return { title, blocks };
}

function renderItem(text: string) {
  const m = text.match(/^([^:]{2,40}):\s+(.*)$/);
  if (!m) return text;
  return (
    <>
      <strong className="font-semibold text-stone-900 dark:text-white">{m[1]}:</strong> {m[2]}
    </>
  );
}

export function FooterInfoModal({
  page,
  onClose,
  action,
}: {
  page: FooterPageKey | null;
  onClose: () => void;
  action?: { label: string; onClick: () => void };
}) {
  const parsed = useMemo(() => (page ? parsePage(PAGES[page]) : null), [page]);

  useEffect(() => {
    if (!page) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page, onClose]);

  if (!page || !parsed) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={parsed.title}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-amber-500/20 bg-white dark:bg-[#161518] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-stone-200 dark:border-amber-500/15">
          <h2 className="font-display text-base sm:text-lg font-bold text-stone-950 dark:text-white capitalize">
            {parsed.title.toLowerCase()}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-3 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
          {parsed.blocks.map((b, i) =>
            b.type === 'heading' ? (
              <h3 key={i} className="pt-2 text-sm font-bold text-stone-950 dark:text-amber-300">
                {b.text}
              </h3>
            ) : b.type === 'para' ? (
              <p key={i}>{b.text}</p>
            ) : (
              <ul key={i} className="list-disc pl-5 space-y-1.5 marker:text-amber-500">
                {b.items.map((it, j) => (
                  <li key={j}>{renderItem(it)}</li>
                ))}
              </ul>
            )
          )}
        </div>
        {action && (
          <div className="px-5 py-3 border-t border-stone-200 dark:border-amber-500/15">
            <button
              type="button"
              onClick={() => {
                onClose();
                action.onClick();
              }}
              className="w-full rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-4 py-2.5 text-sm font-bold text-stone-950 cursor-pointer hover:brightness-105"
            >
              {action.label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
