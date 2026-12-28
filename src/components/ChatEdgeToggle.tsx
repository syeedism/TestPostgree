import { ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react';

/**
 * A faint tab on the screen edge that opens and closes chat in one tap. With chat closed it sits on
 * the right edge; with chat open it sits on the chat's left edge. It brightens on hover or touch.
 */
export function ChatEdgeToggle({
  mobileOpen,
  desktopOpen,
  roomOpen,
  hideOnMobile = false,
  onOpenMobile,
  onCloseMobile,
  onToggleDesktop,
}: {
  mobileOpen: boolean;
  desktopOpen: boolean;
  roomOpen: boolean;
  /** A game fills the phone screen, so the tab stays out of its way. */
  hideOnMobile?: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
}) {
  const tab =
    'fixed top-1/2 -translate-y-1/2 flex h-16 w-6 cursor-pointer flex-col items-center justify-center gap-1 border border-[var(--wallet-border)] bg-white/70 text-slate-700 opacity-45 shadow-md backdrop-blur-md transition-[opacity,transform] duration-200 hover:opacity-100 focus-visible:opacity-100 active:opacity-100 dark:border-white/10 dark:bg-night-900/70 dark:text-mist-100';
  return (
    <>
      {/* Phones and tablets: the chat is a drawer from the right */}
      {!hideOnMobile && (
        <button
          type="button"
          onClick={mobileOpen ? onCloseMobile : onOpenMobile}
          aria-label={mobileOpen ? 'Close chat' : 'Open chat'}
          title={mobileOpen ? 'Close chat' : 'Open chat'}
          data-testid="chat-edge-toggle-mobile"
          className={`${tab} lg:hidden ${
            mobileOpen
              ? 'z-[56] left-0 rounded-r-xl border-l-0 sm:left-auto sm:right-[min(100%,36rem)] sm:rounded-l-xl sm:rounded-r-none sm:border-l sm:border-r-0'
              : 'z-[45] right-0 rounded-l-xl border-r-0'
          }`}
        >
          {mobileOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!mobileOpen && <MessageSquare className="h-3 w-3" aria-hidden="true" />}
        </button>
      )}
      {/* Computers: the chat is a panel docked on the right */}
      {!roomOpen && (
        <button
          type="button"
          onClick={onToggleDesktop}
          aria-label={desktopOpen ? 'Hide chat' : 'Show chat'}
          title={desktopOpen ? 'Hide chat' : 'Show chat'}
          data-testid="chat-edge-toggle-desktop"
          className={`${tab} z-[45] hidden rounded-l-xl border-r-0 lg:flex ${
            desktopOpen ? 'right-[300px] xl:right-[320px] 2xl:right-[340px]' : 'right-0'
          }`}
        >
          {desktopOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!desktopOpen && <MessageSquare className="h-3 w-3" aria-hidden="true" />}
        </button>
      )}
    </>
  );
}
