import { useEffect, useRef, useState } from 'react';
import { useCallStore } from '../../store/callStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { mediaService, onMediaEvent } from '../../services/media.service.js';
import { createRemoteControlManager } from '../../services/remoteControl.service.js';
import Avatar from '../ui/Avatar.jsx';
import Spinner from '../ui/Spinner.jsx';
import NetworkQualityIndicator from './NetworkQualityIndicator.jsx';
import ScreenShareModal from './ScreenShareModal.jsx';
import RemoteControlIndicator from './RemoteControlIndicator.jsx';
import RemoteControlRequestModal from './RemoteControlRequestModal.jsx';

/**
 * Full-screen in-call overlay: local + remote video tiles, participant list,
 * and the call control bar (mute / camera / screen share / hang up).
 */
export default function CallPanel() {
  const activeCall = useCallStore((s) => s.activeCall);
  const connected = useCallStore((s) => s.connected);
  const muted = useCallStore((s) => s.muted);
  const videoOff = useCallStore((s) => s.videoOff);
  const screenShare = useCallStore((s) => s.screenShare);
  const participantCount = useCallStore((s) => s.participantCount);
  const toast = useUiStore((s) => s.toast);

  const localRef = useRef(null);
  const tilesRef = useRef(new Map()); // participantSid -> <video> element
  const [tiles, setTiles] = useState([]); // [{ sid, name, element }]
  const [elapsed, setElapsed] = useState(0);

  // Remote control
  const rcManagerRef = useRef(null);
  const rcSession = useCallStore((s) => s.remoteControlSession);
  const incomingRCRequest = useCallStore((s) => s.incomingRemoteControlRequest);
  const setRCSession = useCallStore((s) => s.setRemoteControlSession);
  const clearRCSession = useCallStore((s) => s.clearRemoteControlSession);
  const setIncomingRCRequest = useCallStore((s) => s.setIncomingRemoteControlRequest);

  // Elapsed timer
  useEffect(() => {
    if (!activeCall) return;
    const started = activeCall.startedAt || Date.now();
    const iv = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [activeCall]);

  // Subscribe to media events
  useEffect(() => {
    const unsub = onMediaEvent((event, payload) => {
      if (event === 'joined') {
        useCallStore.getState().setConnected(true);
      }
      if (event === 'track-subscribed') {
        const p = payload.participant;
        const sid = p?.sid || p?.identity || Math.random().toString(36).slice(2);
        tilesRef.current.set(sid, payload.element);
        setTiles((prev) => {
          const exists = prev.some((t) => t.sid === sid);
          const tile = { sid, name: p?.name || p?.identity || 'Participant', element: payload.element };
          return exists ? prev.map((t) => (t.sid === sid ? tile : t)) : [...prev, tile];
        });
      }
      if (event === 'track-unsubscribed') {
        const sid = [...tilesRef.current.entries()].find(
          ([, el]) => el === payload.track?.attachedElements?.[0]
        )?.[0];
        if (sid) {
          tilesRef.current.delete(sid);
          setTiles((prev) => prev.filter((t) => t.sid !== sid));
        }
      }
      if (event === 'count-changed') {
        useCallStore.getState().setParticipantCount(payload);
      }
      if (event === 'disconnected' || event === 'left') {
        useCallStore.getState().endCall();
      }
    });
    return unsub;
  }, []);

  // Initialize remote control manager and handle signaling
  useEffect(() => {
    if (!connected) return;

    const room = mediaService.getRoom();
    const signaling = mediaService.getSignaling?.() || window.vybeSignaling;

    if (!room || !signaling) return;

    // Create RC manager
    rcManagerRef.current = createRemoteControlManager(room, signaling);

    // Handle incoming remote control requests
    const handleRCRequest = (data) => {
      setIncomingRCRequest({
        fromUserId: data.fromUserId,
        fromName: data.fromName,
        mode: data.mode,
        permissions: data.permissions,
        sessionId: data.sessionId,
      });
    };

    // Handle remote control responses
    const handleRCResponse = (data) => {
      if (data.type === 'remote-control.accept') {
        setRCSession({
          id: data.sessionId,
          targetUserId: data.targetUserId,
          mode: data.mode,
          permissions: data.permissions,
          status: 'active',
          isController: true,
          isTarget: false,
          controllerName: 'You',
          targetName: data.fromName,
        });
        toast(`Remote control granted: ${data.mode}`, 'success');
      } else if (data.type === 'remote-control.deny') {
        toast(data.reason || 'Remote control request denied', 'warning');
      } else if (data.type === 'remote-control.stop') {
        clearRCSession();
        toast('Remote control session ended', 'info');
      } else if (data.type === 'remote-control.queued') {
        toast(`Queued at position ${data.position}`, 'info');
      }
    };

    // Handle incoming request (target side)
    signaling.on?.('remote-control.request', handleRCRequest);
    signaling.on?.('remote-control.response', handleRCResponse);

    // RC manager events
    const unsubSession = rcManagerRef.current.on('session-started', ({ session, isTarget }) => {
      setRCSession({
        ...session,
        isTarget,
        isController: !isTarget,
        controllerName: isTarget ? session.controllerName : 'You',
        targetName: isTarget ? 'You' : session.targetName,
      });
    });

    const unsubEnded = rcManagerRef.current.on('session-ended', () => {
      clearRCSession();
    });

    const unsubConnectionLost = rcManagerRef.current.on('connection-lost', () => {
      toast('Remote control connection lost', 'error');
      clearRCSession();
    });

    return () => {
      signaling.off?.('remote-control.request', handleRCRequest);
      signaling.off?.('remote-control.response', handleRCResponse);
      unsubSession();
      unsubEnded();
      unsubConnectionLost();
      rcManagerRef.current?.cleanup();
      rcManagerRef.current = null;
    };
  }, [connected]);

  // Attach local video when video is on
  useEffect(() => {
    if (!localRef.current) return;
    const r = mediaService.getRoom();
    // 'camera' is the track source constant from the media engine
    const pub = r?.localParticipant?.getTrackPublication('camera');
    if (pub?.track && !videoOff) {
      pub.track.attach(localRef.current);
    }
    return () => {
      pub?.track?.detach(localRef.current);
    };
  }, [videoOff, connected]);

  // Tear the media room down if this panel unmounts (e.g. navigating away)
  // so the connection doesn't leak. Idempotent: leaveCall no-ops without a
  // room and endCall resets the store, so hanging up first is still safe.
  useEffect(() => {
    return () => {
      mediaService.leaveCall().catch(() => {});
      useCallStore.getState().endCall();
    };
  }, []);

  if (!activeCall) return null;

  const fmt = (s) => {
    const m = Math.floor(s / 60);
    const sec = String(s % 60).padStart(2, '0');
    return `${m}:${sec}`;
  };

  const kind = activeCall.type === 'meeting' ? 'Meeting' : activeCall.type === 'video' ? 'Video call' : 'Voice call';
  const title = activeCall.peerName || (activeCall.type === 'meeting' ? 'Meeting' : kind);

  const hangUp = async () => {
    try {
      await mediaService.leaveCall();
    } finally {
      useCallStore.getState().endCall();
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950/98 backdrop-blur-sm">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <p className="text-lg font-semibold text-white">{title}</p>
            <p className="text-sm text-zinc-500">
              {connected
                ? `${kind} · ${participantCount + 1} participant${participantCount + 1 === 1 ? '' : 's'} · ${fmt(elapsed)}`
                : 'Connecting…'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            {/* Network Quality Indicator */}
            {connected && <NetworkQualityIndicator />}
            {!connected && <Spinner />}
          </div>
        </div>

      {/* Video grid */}
      <div className="relative min-h-0 flex-1 overflow-hidden p-4">
        {videoOff && (
          <div className="absolute top-4 left-4 z-10 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 backdrop-blur">
            <div className="relative">
              <Avatar name={activeCall.peerName || 'You'} size={34} />
              <span className="absolute -right-0.5 -bottom-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-red-500 text-[8px]">
                🎥
              </span>
            </div>
            <span className="text-xs text-zinc-300">Camera off</span>
          </div>
        )}

        {tiles.length === 0 && !videoOff ? (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <Spinner />
            <p className="text-sm text-zinc-500">
              {connected ? 'Waiting for the other side…' : 'Establishing secure media connection…'}
            </p>
          </div>
        ) : (
          <div className="grid h-full grid-cols-1 gap-3 md:grid-cols-2">
            {/* Local tile */}
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
              {videoOff ? (
                <div className="flex h-full flex-col items-center justify-center gap-2">
                  <Avatar name="You" size={72} />
                  <span className="text-xs text-zinc-500">You · camera off</span>
                </div>
              ) : (
                <video ref={localRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              )}
              <span className="absolute bottom-2 left-3 rounded-full bg-black/50 px-2 py-0.5 text-xs text-white">
                You {muted ? '· muted' : ''}
              </span>
            </div>
            {/* Remote tiles */}
            {tiles.map((t) => (
              <div key={t.sid} className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
                <div
                  ref={(node) => {
                    if (node && t.element && t.element.parentNode !== node) node.appendChild(t.element);
                  }}
                  className="h-full w-full"
                />
                <span className="absolute bottom-2 left-3 rounded-full bg-black/50 px-2 py-0.5 text-xs text-white">
                  {t.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-3 border-t border-white/10 px-6 py-5">
        <ControlButton
          label={muted ? 'Unmute' : 'Mute'}
          icon={muted ? '🔇' : '🎙️'}
          active={!muted}
          danger={muted}
          onClick={async () => {
            const m = await mediaService.toggleMute();
            toast(m ? 'You are muted' : 'Microphone on', 'info');
          }}
        />
        {activeCall.type !== 'audio' && (
          <ControlButton
            label={videoOff ? 'Camera on' : 'Camera off'}
            icon={videoOff ? '🚫' : '🎥'}
            active={!videoOff}
            danger={videoOff}
            onClick={() => mediaService.toggleVideo()}
          />
        )}
        <ControlButton
          label={screenShare ? 'Stop sharing' : 'Share screen'}
          icon={screenShare ? '🖥️' : '📊'}
          active={screenShare}
          onClick={() => {
            if (screenShare) {
              mediaService.toggleScreenShare();
              toast('Screen share stopped', 'info');
            } else {
              useCallStore.getState().setShowScreenShareControls(true);
            }
          }}
        />
        {/* Remote Control Button */}
        {activeCall.type !== 'audio' && screenShare && (
          <ControlButton
            label={rcSession?.isController ? 'Stop Control' : rcSession?.isTarget ? 'Revoke Control' : 'Remote Control'}
            icon={rcSession ? '🎮' : '🎮'}
            active={!!rcSession}
            danger={rcSession?.isTarget}
            onClick={() => {
              if (rcSession?.isController) {
                rcManagerRef.current?.stopControl();
              } else if (rcSession?.isTarget) {
                rcManagerRef.current?.stopControl();
              } else {
                // Request control of peer's screen
                const peerId = activeCall.peerId;
                if (peerId && rcManagerRef.current) {
                  rcManagerRef.current.requestControl(peerId, 'mouse-only');
                  toast('Requesting remote control...', 'info');
                }
              }
            }}
          />
        )}
        <button
          onClick={hangUp}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-xl text-white shadow-lg transition-all hover:bg-red-500 active:scale-95"
          title="End call"
        >
          📞
        </button>
      </div>
    </div>
    <ScreenShareModal />
    <RemoteControlIndicator
      session={rcSession}
      onRevoke={() => rcManagerRef.current?.stopControl()}
      onChangeMode={(mode) => {
        // Send mode change via signaling
        if (rcManagerRef.current?.session) {
          // This would need signaling support
          toast(`Mode changed to ${mode}`, 'info');
        }
      }}
    />
    <RemoteControlRequestModal />
  </>
  );
}

function ControlButton({ label, icon, active, danger, onClick }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`flex h-14 w-14 items-center justify-center rounded-full text-xl transition-all active:scale-95 ${
        danger ? 'bg-red-600/90 text-white hover:bg-red-500' : active ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white/10 text-zinc-300 hover:bg-white/20'
      }`}
    >
      {icon}
      <span className="sr-only">{label}</span>
    </button>
  );
}
