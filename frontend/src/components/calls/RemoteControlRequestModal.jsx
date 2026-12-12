import { useState, useEffect } from 'react';
import { Gamepad2, MousePointer, Eye, Pencil, Mic, Check } from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
import { MODE_INFO, RemoteControlMode, MODE_PERMISSIONS } from '../../services/remoteControl.service.js';
import { signalingService } from '../../services/signaling.service.js';
import { createPortal } from 'react-dom';
import Avatar from '../ui/Avatar.jsx';

const MODE_ICONS = {
  [RemoteControlMode.FULL]: Gamepad2,
  [RemoteControlMode.MOUSE_ONLY]: MousePointer,
  [RemoteControlMode.VIEW_ONLY]: Eye,
  [RemoteControlMode.ANNOTATE]: Pencil,
  [RemoteControlMode.PRESENTER]: Mic,
};

/**
 * Modal for incoming remote control requests
 * Shows permission details and allows accept/deny
 */
export default function RemoteControlRequestModal({ onAccept, onDeny }) {
  const incomingRequest = useCallStore((s) => s.incomingRemoteControlRequest);
  const setIncomingRequest = useCallStore((s) => s.setIncomingRemoteControlRequest);

  const [selectedMode, setSelectedMode] = useState(RemoteControlMode.MOUSE_ONLY);
  const [countdown, setCountdown] = useState(30);

  useEffect(() => {
    if (!incomingRequest) return;
    // Auto-deny after 30 seconds
    const timer = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          clearInterval(timer);
          handleDeny();
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    setCountdown(30);
    return () => clearInterval(timer);
  }, [incomingRequest]);

  const handleAccept = (e) => {
    // Reject synthetic/injected clicks to prevent a controller from self-approving
    if (e && e.isTrusted === false) return;
    if (incomingRequest && onAccept) {
      onAccept({
        ...incomingRequest,
        mode: selectedMode,
        permissions: MODE_PERMISSIONS[selectedMode],
      });
    } else {
      setIncomingRequest(null);
    }
  };

  const handleDeny = () => {
    if (incomingRequest && onDeny) {
      onDeny(incomingRequest);
    } else if (incomingRequest) {
      signalingService.sendRemoteControlDeny(
        incomingRequest.fromUserId,
        incomingRequest.sessionId,
        'Denied by user'
      );
      setIncomingRequest(null);
    } else {
      setIncomingRequest(null);
    }
  };

  if (!incomingRequest) return null;

  const { fromName, mode: requestedMode } = incomingRequest;
  const requestedInfo = MODE_INFO[requestedMode] || MODE_INFO[RemoteControlMode.FULL];
  const RequestedIcon = MODE_ICONS[requestedMode] || Gamepad2;

  return createPortal(
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/90 backdrop-blur-sm" onClick={handleDeny}>
      <div className="w-full max-w-md mx-4 bg-zinc-950 rounded-2xl border border-white/10 shadow-2xl overflow-hidden animate-slide-up" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar
              name={fromName}
              src={incomingRequest.fromAvatarUrl || undefined}
              size={44}
            />
            <div>
              <p className="text-lg font-semibold text-white">Remote Control Request</p>
              <p className="text-sm text-zinc-400">{fromName} wants to control your shared screen</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-mono font-bold text-red-400">{countdown}s</p>
            <p className="text-xs text-zinc-500">Auto-deny</p>
          </div>
        </div>

        {/* Requested mode info */}
        <div className="px-6 py-4 border-b border-white/10 bg-white/5">
          <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Requested Access</p>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-900 border border-white/10">
            <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
              <RequestedIcon className="h-5 w-5 text-zinc-200" />
            </div>
            <div>
              <p className="font-medium text-white">{requestedInfo.label}</p>
              <p className="text-sm text-zinc-400">{requestedInfo.description}</p>
            </div>
          </div>
        </div>

        {/* Permission selector (target chooses actual permissions) */}
        <div className="px-6 py-4">
          <p className="text-xs text-zinc-500 uppercase tracking-wider mb-3">Grant Permission Level</p>
          <div className="space-y-2">
            {Object.entries(RemoteControlMode).map(([key, value]) => {
              const info = MODE_INFO[value];
              const perms = MODE_PERMISSIONS[value];
              const ModeIcon = MODE_ICONS[value] || Gamepad2;
              return (
                <button
                  key={value}
                  onClick={() => setSelectedMode(value)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all ${
                    selectedMode === value
                      ? 'border-primary/40 bg-primary/10 text-foreground'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                    <ModeIcon className="h-4.5 w-4.5 text-zinc-200" />
                  </div>
                  <div className="flex-1 text-left min-w-0">
                    <p className="font-medium truncate">{info.label}</p>
                    <p className="text-xs text-zinc-500 truncate">{info.description}</p>
                    <div className="flex gap-1 mt-1">
                      {perms.mouse && <span className="px-1.5 py-0.5 text-[10px] bg-primary/15 text-primary rounded">Mouse</span>}
                      {perms.keyboard && <span className="px-1.5 py-0.5 text-[10px] bg-green-500/20 text-green-400 rounded">Keyboard</span>}
                      {perms.clipboard && <span className="px-1.5 py-0.5 text-[10px] bg-purple-500/20 text-purple-400 rounded">Clipboard</span>}
                      {perms.fileTransfer && <span className="px-1.5 py-0.5 text-[10px] bg-orange-500/20 text-orange-400 rounded">Files</span>}
                    </div>
                  </div>
                  {selectedMode === value && <Check className="h-4 w-4 text-primary shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions (Default focus on Deny) */}
        <div className="px-6 py-4 border-t border-white/10 flex gap-3">
          <button
            type="button"
            autoFocus
            onClick={handleDeny}
            className="flex-1 px-4 py-3 rounded-xl border border-white/20 bg-white/10 text-white font-semibold hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/50 transition-colors"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className="flex-1 px-4 py-3 rounded-xl bg-primary text-primary-foreground font-medium hover:opacity-90 transition-colors"
          >
            Allow
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}