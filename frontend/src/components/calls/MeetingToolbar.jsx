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
} from 'lucide-react';

export default function MeetingToolbar({
  effectiveVisible,
  immersiveMode,
  muted,
  videoOff,
  screenShare,
  sidebarVisible,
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
        className={`pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3 transition-all duration-300 ${
          effectiveVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-6 opacity-0'
        }`}
      >
        <div className="pointer-events-auto relative flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 px-3 py-2 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-[#131926]/85 sm:gap-2 sm:px-4">
          <button
            onClick={onToggleMute}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${
              muted
                ? 'bg-red-500/15 text-red-600 hover:bg-red-500/25 dark:text-red-400'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15'
            }`}
            title={muted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {muted ? <MicOff size={18} /> : <Mic size={18} />}
            <span className="hidden md:inline">{muted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            onClick={onToggleVideo}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${
              videoOff
                ? 'bg-red-500/15 text-red-600 hover:bg-red-500/25 dark:text-red-400'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15'
            }`}
            title={videoOff ? 'Turn camera on' : 'Turn camera off'}
          >
            {videoOff ? <VideoOff size={18} /> : <Video size={18} />}
            <span className="hidden md:inline">{videoOff ? 'Start Video' : 'Stop Video'}</span>
          </button>

          <button
            onClick={onToggleScreenShare}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 ${
              screenShare
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15'
            }`}
            title={screenShare ? 'Stop screen share' : 'Share screen'}
          >
            {screenShare ? <MonitorOff size={18} /> : <Monitor size={18} />}
            <span className="hidden md:inline">{screenShare ? 'Stop Share' : 'Share'}</span>
          </button>

          <button
            onClick={onOpenInvite}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 text-xs font-medium text-zinc-900 transition-all hover:bg-zinc-200 active:scale-95 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
            title="Invite participants"
          >
            <UserPlus size={18} />
            <span className="hidden lg:inline">Invite</span>
          </button>

          <button
            onClick={onToggleSidebar}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all active:scale-95 ${
              sidebarVisible
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15'
            }`}
            title={sidebarVisible ? 'Hide participants' : 'Show participants'}
          >
            <Users size={18} />
            <span className="text-[11px] font-semibold">{totalParticipants}</span>
          </button>

          <div className="relative">
            <button
              onClick={onToggleMoreMenu}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-all active:scale-95 ${
                showMoreMenu
                  ? 'bg-blue-600 text-white'
                  : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15'
              }`}
              title="More settings"
            >
              <MoreHorizontal size={18} />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 bottom-13 z-50 w-56 rounded-2xl border border-zinc-200 bg-white p-1.5 text-xs shadow-2xl dark:border-white/10 dark:bg-[#161D2C]">
                <button
                  onClick={onOpenDevices}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  <SlidersHorizontal size={14} className="text-blue-500" />
                  <span>Audio &amp; Video Devices</span>
                </button>
                <button
                  onClick={onOpenShareOptions}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  <Settings2 size={14} className="text-blue-500" />
                  <span>Share Quality &amp; Options</span>
                </button>
                <button
                  onClick={onToggleAutoHide}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  <span className="flex items-center gap-2.5">
                    <EyeOff size={14} className="text-blue-500" />
                    <span>Auto-hide toolbar</span>
                  </span>
                  <span className={`text-[10px] font-semibold ${autoHideEnabled ? 'text-emerald-500' : 'text-zinc-400'}`}>
                    {autoHideEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  onClick={onToggleImmersive}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  <Presentation size={14} className="text-blue-500" />
                  <span>Immersive Presentation</span>
                </button>
              </div>
            )}
          </div>

          <div className="mx-0.5 hidden h-6 w-px bg-zinc-200 dark:bg-white/10 sm:block" />

          <button
            onClick={onLeave}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition-all hover:bg-red-500 active:scale-95"
            title={isMeeting ? 'Leave meeting' : 'End call'}
          >
            <PhoneOff size={17} />
            <span className="hidden sm:inline">{isMeeting ? 'Leave' : 'End'}</span>
          </button>

          {isHost && (
            <button
              onClick={onConfirmEndAll}
              className="inline-flex h-10 items-center rounded-full border border-red-500/40 bg-red-500/10 px-3 text-xs font-semibold text-red-600 transition-colors hover:bg-red-600 hover:text-white dark:text-red-400"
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
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all hover:bg-black/90"
            title="Show controls"
          >
            <Eye size={14} />
            <span>Show Controls</span>
          </button>
        ) : (
          <button
            onClick={onToggleToolbarVisible}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/85 text-zinc-700 shadow-lg backdrop-blur-md transition-all hover:bg-white dark:border-white/10 dark:bg-[#131926]/85 dark:text-zinc-200 dark:hover:bg-[#1A2233]"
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
