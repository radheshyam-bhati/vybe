import { useState, useEffect } from 'react';
import { useCallStore } from '../../store/callStore.js';
import { MODE_INFO, RemoteControlMode, MODE_PERMISSIONS } from '../../services/remoteControl.service.js';
import { createPortal } from 'react-dom';

/**
 * Modal for incoming remote control requests
 * Shows permission details and allows accept/deny
 */
export default function RemoteControlRequestModal() {
  const incomingRequest = useCallStore((s) => s.incomingRemoteControlRequest);
  const setIncomingRequest = useCallStore((s) => s.setIncomingRemoteControlRequest);
  const { remoteControl } = useCallStore(); // We'll add this to store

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

  const handleAccept = () => {
    if (incomingRequest && remoteControl?.acceptControl) {
      remoteControl.acceptControl({
        ...incomingRequest,
        mode: selectedMode,
        permissions: MODE_PERMISSIONS[selectedMode],
      });
    }
    setIncomingRequest(null);
  };

  const handleDeny = () => {
    if (incomingRequest) {
      // Send deny via signaling
      // This would be handled by the remoteControl service
    }
    setIncomingRequest(null);
  };

  if (!incomingRequest) return null;

  const { fromName, mode: requestedMode } = incomingRequest;
  const requestedInfo = MODE_INFO[requestedMode] || MODE_INFO[RemoteControlMode.FULL];

  return createPortal(
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/90 backdrop-blur-sm" onClick={handleDeny}>
      <div className="w-full max-w-md mx-4 bg-zinc-950 rounded-2xl border border-white/10 shadow-2xl overflow-hidden animate-slide-up" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center text-2xl">
              🎮
            </div>
            <div>
              <p className="text-lg font-semibold text-white">Remote Control Request</p>
              <p className="text-sm text-zinc-400">{fromName} wants to control your screen</p>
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
            <span className="text-3xl">{requestedInfo.icon}</span>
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
                  <span className="text-2xl">{info.icon}</span>
                  <div className="flex-1 text-left min-w-0">
                    <p className="font-medium truncate">{info.label}</p>
                    <p className="text-xs text-zinc-500 truncate">{info.description}</p>
                    <div className="flex gap-1 mt-1">
                      {perms.mouse && <span className="px-1.5 py-0.5 text-[10px] bg-blue-500/20 text-blue-400 rounded">Mouse</span>}
                      {perms.keyboard && <span className="px-1.5 py-0.5 text-[10px] bg-green-500/20 text-green-400 rounded">Keyboard</span>}
                      {perms.clipboard && <span className="px-1.5 py-0.5 text-[10px] bg-purple-500/20 text-purple-400 rounded">Clipboard</span>}
                      {perms.fileTransfer && <span className="px-1.5 py-0.5 text-[10px] bg-orange-500/20 text-orange-400 rounded">Files</span>}
                    </div>
                  </div>
                  {selectedMode === value && <span className="text-primary">✓</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 py-4 border-t border-white/10 flex gap-3">
          <button
            onClick={handleDeny}
            className="flex-1 px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-zinc-300 font-medium hover:bg-white/10 transition-colors"
          >
            Deny
          </button>
          <button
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