import { Gamepad2, MousePointerClick, Square, MousePointer, Eye, Pencil, Mic } from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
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

  if (!session || session.status !== 'active') return null;

  const modeInfo = MODE_INFO[session.mode] || MODE_INFO[RemoteControlMode.FULL];
  const ModeIcon = MODE_ICONS[session.mode] || Gamepad2;
  const otherName = isTarget ? session.controllerName : session.targetName;

  return (
    <div className="fixed top-0 left-0 right-0 z-50 animate-slide-down border-b border-white/10">
      <div className="bg-gradient-to-r from-zinc-950/95 to-zinc-900/95 backdrop-blur-sm px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {/* Status indicator */}
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
              <span className="text-white">
                {isTarget ? <Gamepad2 className="h-4 w-4" /> : <MousePointerClick className="h-4 w-4" />}
              </span>
            </div>

            {/* Main message */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">
                {isTarget
                  ? `${otherName} is controlling your screen`
                  : `You are controlling ${otherName}'s screen`}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                Mode: {modeInfo.label} — {modeInfo.description}
              </p>
            </div>

            {/* Mode badge */}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${modeInfo.color} border-current/30 bg-current/10 whitespace-nowrap flex-shrink-0`}>
              <ModeIcon className="h-3.5 w-3.5" />
              <span>{modeInfo.label}</span>
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Mode changer (for target) */}
            {isTarget && onChangeMode && (
              <select
                value={session.mode}
                onChange={(e) => onChangeMode(e.target.value)}
                className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {Object.entries(RemoteControlMode).map(([key, value]) => (
                  <option key={value} value={value}>
                    {MODE_INFO[value].label}
                  </option>
                ))}
              </select>
            )}

            {/* Revoke/Stop button */}
            <button
              onClick={onRevoke}
              className="px-3 py-1.5 rounded-lg bg-red-600/90 text-white text-sm font-medium hover:bg-red-500 transition-colors flex items-center gap-1.5"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>{isTarget ? 'Stop Sharing' : 'Stop Control'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}