import { useEffect } from 'react';
import { Gamepad2, MousePointerClick, Square, MousePointer, Eye, Pencil, Mic, ShieldAlert } from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
import { mediaService } from '../../services/media.service.js';
import { MODE_INFO, RemoteControlMode } from '../../services/remoteControl.service.js';

const MODE_ICONS = {
  [RemoteControlMode.FULL]: Gamepad2,
  [RemoteControlMode.MOUSE_ONLY]: MousePointer,
  [RemoteControlMode.VIEW_ONLY]: Eye,
  [RemoteControlMode.ANNOTATE]: Pencil,
  [RemoteControlMode.PRESENTER]: Mic,
};

/**
 * Remote Control Indicator Banner
 * Shows when someone is controlling your screen (or you're controlling theirs)
 */
export default function RemoteControlIndicator({ session, onRevoke, onChangeMode }) {
  const { screenShare } = useCallStore();
  const isTarget = session?.isTarget;
  const isController = session?.isController;

  useEffect(() => {
    if (!session || session.status !== 'active') return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Escape') {
        e.preventDefault();
        onRevoke?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [session, onRevoke]);

  if (!session || session.status !== 'active') return null;

  const modeInfo = MODE_INFO[session.mode] || MODE_INFO[RemoteControlMode.FULL];
  const ModeIcon = MODE_ICONS[session.mode] || Gamepad2;
  const otherName = isTarget ? session.controllerName : session.targetName;

  return (
    <>
      {/* Persistent non-dismissible screen-edge border while control is active */}
      <div className="pointer-events-none fixed inset-0 z-50 border-4 border-amber-500/80" />
      <div className="fixed top-0 left-0 right-0 z-50 animate-slide-down border-b border-amber-500/40">
        <div className="bg-zinc-950/95 backdrop-blur-sm px-6 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                <span className="text-amber-400">
                  {isTarget ? <Gamepad2 className="h-4 w-4" /> : <MousePointerClick className="h-4 w-4" />}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {isTarget
                    ? `${otherName} is controlling your screen`
                    : `You are controlling ${otherName}'s screen`}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  Mode: {modeInfo.label} — Press Ctrl+Shift+Esc (or Cmd+Shift+Esc) to kill instantly
                </p>
              </div>

              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${modeInfo.color} border-current/30 bg-current/10 whitespace-nowrap flex-shrink-0`}>
                <ModeIcon className="h-3.5 w-3.5" />
                <span>{modeInfo.label}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={onRevoke}
                className="px-3 py-1.5 rounded-lg bg-red-600/90 text-white text-xs font-semibold hover:bg-red-500 transition-colors flex items-center gap-1.5"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{isTarget ? 'Revoke Control' : 'Release Control'}</span>
              </button>
              {isTarget && screenShare && (
                <button
                  type="button"
                  onClick={() => {
                    onRevoke?.();
                    mediaService.toggleScreenShare().catch(() => {});
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-950/60 text-red-200 text-xs font-semibold hover:bg-red-900/70 transition-colors flex items-center gap-1.5"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop Sharing</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}