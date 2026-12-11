import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  UserPlus,
  Users,
  MoreHorizontal,
  SlidersHorizontal,
  Settings2,
  Eye,
  EyeOff,
  Presentation,
  PhoneOff,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from 'lucide-react';
import BudgetChip from './BudgetChip.jsx';

export default function MeetingToolbar({
  effectiveVisible,
  immersiveMode,
  muted,
  videoOff,
  screenShare,
  sidebarVisible,
  chatVisible,
  unreadChatCount = 0,
  totalParticipants,
  isMeeting,
  isHost,
  showMoreMenu,
  autoHideEnabled,
  onToggleMute,
  onToggleVideo,
  onToggleScreenShare,
  onOpenInvite,
  onToggleSidebar,
  onToggleChat,
  onToggleMoreMenu,
  onOpenDevices,
  onOpenShareOptions,
  onToggleAutoHide,
  onToggleImmersive,
  onLeave,
  onConfirmEndAll,
  onToggleToolbarVisible,
}) {
  return (
    <>
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3 transition-all duration-300 ${effectiveVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-6 opacity-0'
          }`}
      >
        <div className="pointer-events-auto relative flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 px-3 py-2 shadow-xl backdrop-blur-xl dark:border-border dark:bg-card/95 sm:gap-2 sm:px-4">
          <button
            onClick={onToggleMute}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${muted
                ? 'bg-destructive/15 text-destructive hover:bg-destructive/25'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
              }`}
            title={muted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {muted ? <MicOff size={18} /> : <Mic size={18} />}
            <span className="hidden md:inline">{muted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            onClick={onToggleVideo}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${videoOff
                ? 'bg-destructive/15 text-destructive hover:bg-destructive/25'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
              }`}
            title={videoOff ? 'Turn camera on' : 'Turn camera off'}
          >
            {videoOff ? <VideoOff size={18} /> : <Video size={18} />}
            <span className="hidden md:inline">{videoOff ? 'Start Video' : 'Stop Video'}</span>
          </button>

          <button
            onClick={onToggleScreenShare}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${screenShare
                ? 'bg-success text-primary-foreground hover:opacity-90'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
              }`}
            title={screenShare ? 'Stop screen share' : 'Share screen'}
          >
            {screenShare ? <MonitorOff size={18} /> : <Monitor size={18} />}
            <span className="hidden md:inline">{screenShare ? 'Stop Share' : 'Share'}</span>
          </button>

          <button
            onClick={onOpenInvite}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 text-xs font-medium text-zinc-900 transition-all hover:bg-zinc-200 active:scale-95 dark:bg-[#181818] dark:text-white dark:hover:bg-accent"
            title="Invite participants"
          >
            <UserPlus size={18} />
            <span className="hidden lg:inline">Invite</span>
          </button>

          {isMeeting && (
            <button
              onClick={onToggleChat}
              className={`relative inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all active:scale-95 ${
                chatVisible
                  ? 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-primary-foreground dark:hover:bg-zinc-200'
                  : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
              }`}
              title={chatVisible ? 'Hide meeting chat' : 'Open meeting chat'}
            >
              <MessageSquare size={18} />
              <span className="hidden lg:inline">Chat</span>
              {unreadChatCount > 0 && !chatVisible && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>
          )}

          {/* Budget Chip - LiveKit quota (meetings only) */}
          {isMeeting && (
            <BudgetChip expectedParticipants={totalParticipants} expectedDurationMinutes={30} showDetails={true} />
          )}

          <button
            onClick={onToggleSidebar}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all active:scale-95 ${sidebarVisible
                ? 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-primary-foreground dark:hover:bg-zinc-200'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
              }`}
            title={sidebarVisible ? 'Hide participants' : 'Show participants'}
          >
            <Users size={18} />
            <span className="text-[11px] font-semibold">{totalParticipants}</span>
          </button>

          <div className="relative">
            <button
              onClick={onToggleMoreMenu}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-all active:scale-95 ${showMoreMenu
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-primary-foreground'
                  : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-[#181818] dark:text-white dark:hover:bg-accent'
                }`}
              title="More settings"
            >
              <MoreHorizontal size={18} />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 bottom-13 z-50 w-56 rounded-2xl border border-zinc-200 bg-white p-1.5 text-xs shadow-2xl dark:border-border dark:bg-[#181818]">
                <button
                  onClick={onOpenDevices}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-accent"
                >
                  <SlidersHorizontal size={14} className="text-zinc-700 dark:text-white" />
                  <span>Audio &amp; Video Devices</span>
                </button>
                <button
                  onClick={onOpenShareOptions}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-accent"
                >
                  <Settings2 size={14} className="text-zinc-700 dark:text-white" />
                  <span>Share Quality &amp; Options</span>
                </button>
                <button
                  onClick={onToggleAutoHide}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-accent"
                >
                  <span className="flex items-center gap-2.5">
                    <EyeOff size={14} className="text-zinc-700 dark:text-white" />
                    <span>Auto-hide toolbar</span>
                  </span>
                  <span className={`text-[10px] font-semibold ${autoHideEnabled ? 'text-success' : 'text-muted-foreground'}`}>
                    {autoHideEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  onClick={onToggleImmersive}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-accent"
                >
                  <Presentation size={14} className="text-zinc-700 dark:text-white" />
                  <span>Immersive Presentation</span>
                </button>
              </div>
            )}
          </div>

          <div className="mx-0.5 hidden h-6 w-px bg-zinc-200 dark:bg-border sm:block" />

          <button
            onClick={onLeave}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-destructive px-4 text-xs font-semibold text-white transition-all hover:opacity-90 active:scale-95"
            title={isMeeting ? 'Leave meeting' : 'End call'}
          >
            <PhoneOff size={17} />
            <span className="hidden sm:inline">{isMeeting ? 'Leave' : 'End'}</span>
          </button>

          {isHost && (
            <button
              onClick={onConfirmEndAll}
              className="inline-flex h-10 items-center rounded-full border border-destructive/40 bg-destructive/10 px-3 text-xs font-semibold text-destructive transition-colors hover:bg-destructive hover:text-white"
              title="End meeting for all participants"
            >
              End All
            </button>
          )}
        </div>
      </div>

      {/* Persistent bottom-right visibility toggle */}
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2">
        {immersiveMode ? (
          <button
            onClick={onToggleImmersive}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all hover:bg-accent"
            title="Show controls"
          >
            <Eye size={14} />
            <span>Show Controls</span>
          </button>
        ) : (
          <button
            onClick={onToggleToolbarVisible}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/85 text-zinc-700 shadow-lg backdrop-blur-md transition-all hover:bg-white dark:border-border dark:bg-card/90 dark:text-white dark:hover:bg-accent"
            title={effectiveVisible ? 'Hide bottom toolbar' : 'Show bottom toolbar'}
            aria-label={effectiveVisible ? 'Hide bottom toolbar' : 'Show bottom toolbar'}
          >
            {effectiveVisible ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        )}
      </div>
    </>
  );
}
