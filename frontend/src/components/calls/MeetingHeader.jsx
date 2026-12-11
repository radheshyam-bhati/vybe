import {
  Video,
  Crown,
  LayoutGrid,
  Presentation,
  ShieldCheck,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import NetworkQualityIndicator from './NetworkQualityIndicator.jsx';

export default function MeetingHeader({
  title,
  kind,
  elapsedLabel,
  connected,
  isHost,
  hasScreenShare,
  isPresenting,
  isFullscreen,
  sidebarVisible,
  totalParticipants,
  onToggleViewMode,
  onToggleFullscreen,
  onToggleSidebar,
}) {
  return (
    <header className="flex h-13 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-[#292929] dark:bg-[#0A0A0A]/95 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-900 dark:bg-[#181818] dark:text-white">
          <Video size={16} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-heading text-sm font-semibold">{title}</h2>
            {isHost && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                <Crown size={10} /> Host
              </span>
            )}
          </div>
          <p className="font-mono text-[11px] text-zinc-500 dark:text-[#737373]">
            {connected ? `${kind} · ${elapsedLabel}` : 'Connecting…'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <NetworkQualityIndicator />
        {hasScreenShare && (
          <button
            onClick={onToggleViewMode}
            className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-200 dark:border-[#292929] dark:bg-[#181818] dark:text-white dark:hover:bg-[#222222] sm:inline-flex"
            title={isPresenting ? 'Switch to Gallery View' : 'Switch to Presentation View'}
          >
            {isPresenting ? <LayoutGrid size={13} /> : <Presentation size={13} />}
            <span>{isPresenting ? 'Gallery' : 'Presentation'}</span>
          </button>
        )}
        <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-100/80 px-2.5 py-1 text-[11px] text-zinc-600 dark:border-[#292929] dark:bg-[#111111] dark:text-[#A3A3A3] md:inline-flex">
          <ShieldCheck size={12} className="text-[#35C98A]" />
          Encrypted
        </span>
        <button
          onClick={onToggleFullscreen}
          className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#A3A3A3] dark:hover:bg-[#222222] dark:hover:text-white"
          title={isFullscreen ? 'Exit browser fullscreen' : 'Browser fullscreen'}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <button
          onClick={onToggleSidebar}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            sidebarVisible
              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-[#080808]'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-[#292929] dark:bg-[#181818] dark:text-[#A3A3A3] dark:hover:bg-[#222222] dark:hover:text-white'
          }`}
          title={sidebarVisible ? 'Hide participants sidebar' : 'Show participants sidebar'}
          aria-label={sidebarVisible ? 'Hide participants sidebar' : 'Show participants sidebar'}
        >
          {sidebarVisible ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          <span className="hidden sm:inline">{totalParticipants}</span>
        </button>
      </div>
    </header>
  );
}
