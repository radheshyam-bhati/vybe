import {
  UserPlus,
  X,
  Crown,
  Signal,
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorCog,
} from 'lucide-react';
import Avatar from '../ui/Avatar.jsx';

function ConnectionBadge({ quality }) {
  if (quality == null) return null;
  const label =
    quality === 3 || quality === 'excellent'
      ? 'Excellent'
      : quality === 2 || quality === 'good'
        ? 'Good'
        : quality === 1 || quality === 'poor'
          ? 'Poor'
          : 'Fair';
  const color =
    label === 'Excellent' || label === 'Good'
      ? 'text-emerald-500'
      : label === 'Poor'
        ? 'text-destructive'
        : 'text-amber-500';
  return (
    <span title={`Connection: ${label}`} className={`inline-flex items-center ${color}`}>
      <Signal size={12} />
    </span>
  );
}

export default function MeetingSidebar({
  visible,
  totalParticipants,
  participants,
  remoteCount,
  isHost,
  rcSession,
  onOpenInvite,
  onClose,
  onRequestControl,
  onEndControl,
}) {
  // Disable remote control for group calls (>2 participants)
  const isGroupCall = totalParticipants > 2;
  return (
    <aside
      className={`fixed inset-y-0 right-0 z-30 flex flex-col border-l border-zinc-200 bg-white transition-all duration-300 ease-out dark:border-border dark:bg-secondary lg:static ${visible
        ? 'w-80 translate-x-0 opacity-100'
        : 'pointer-events-none w-0 translate-x-full overflow-hidden border-l-0 opacity-0 lg:translate-x-0'
        }`}
    >
      <div className="flex w-80 shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-border">
        <div className="flex items-center gap-2">
          <h3 className="font-heading text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-muted-foreground">
            Participants
          </h3>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold dark:bg-[#181818]">
            {totalParticipants}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenInvite}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:text-white dark:hover:bg-accent"
            title="Invite people"
          >
            <UserPlus size={13} />
            <span>Invite</span>
          </button>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:text-[#A3A3A3] dark:hover:bg-accent"
            title="Hide sidebar"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="w-80 flex-1 space-y-5 overflow-y-auto p-3.5">
        <div className="space-y-1.5">
          {participants.map((p) => (
            <div
              key={p.sid}
              className={`flex items-center justify-between rounded-xl border px-2.5 py-2 transition-colors ${p.isSpeaking
                ? 'border-success/60 bg-success/10'
                : 'border-zinc-200/80 bg-zinc-50/70 dark:border-border dark:bg-card'
                }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar name={p.name} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium">
                      {p.isLocal ? `${p.name} (You)` : p.name}
                    </span>
                    {p.isLocal && isHost && (
                      <Crown size={11} className="shrink-0 text-amber-500" title="Host" />
                    )}
                  </div>
                  <span className="text-[10px] text-zinc-500 dark:text-muted-foreground">
                    {p.isSpeaking ? 'Speaking' : p.screenSharing ? 'Sharing screen' : 'Connected'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <ConnectionBadge quality={p.connectionQuality} />
                {p.audioEnabled ? (
                  <Mic size={13} className="text-success" />
                ) : (
                  <MicOff size={13} className="text-destructive" />
                )}
                {p.videoEnabled ? (
                  <Video size={13} className="text-zinc-600 dark:text-white" />
                ) : (
                  <VideoOff size={13} className="text-zinc-400/60 dark:text-muted-foreground" />
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2.5 border-t border-zinc-200 pt-4 dark:border-border">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold">
              <MonitorCog size={14} className="text-zinc-700 dark:text-white" />
              <span>Remote Control</span>
            </h4>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-[#181818] dark:text-[#A3A3A3]">
              {rcSession ? 'Active' : isGroupCall ? '1:1 only' : 'Permission required'}
            </span>
          </div>
          {isGroupCall ? (
            <p className="text-[11px] leading-relaxed text-amber-500">
              Remote control is only available in 1:1 calls (FaceTime-style). Current call has {totalParticipants} participants.
            </p>
          ) : (
            <>
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-muted-foreground">
                Assist a participant only after they approve your request. Control can be stopped anytime.
              </p>
              {rcSession ? (
                <button
                  onClick={onEndControl}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-destructive/15 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/25"
                >
                  <MonitorCog size={14} />
                  <span>Stop Control ({rcSession.mode})</span>
                </button>
              ) : (
                <button
                  onClick={onRequestControl}
                  disabled={remoteCount === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:bg-[#181818] dark:text-white dark:hover:bg-accent"
                >
                  <MonitorCog size={14} />
                  <span>Request Remote Control</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
