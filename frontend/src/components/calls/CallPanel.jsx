import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  Settings2,
  PhoneOff,
  MonitorCog,
  ShieldCheck,
  Activity,
  SlidersHorizontal
} from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { mediaService, onMediaEvent } from '../../services/media.service.js';
import { callService } from '../../services/call.service.js';
import { createRemoteControlManager } from '../../services/remoteControl.service.js';
import Avatar from '../ui/Avatar.jsx';
import Spinner from '../ui/Spinner.jsx';
import NetworkQualityIndicator from './NetworkQualityIndicator.jsx';
import ScreenShareModal from './ScreenShareModal.jsx';
import RemoteControlIndicator from './RemoteControlIndicator.jsx';
import RemoteControlRequestModal from './RemoteControlRequestModal.jsx';

/**
 * Full-screen in-call overlay matching the approved preview: meeting top bar,
 * participant video grid, floating control bar and a right-hand participants /
 * remote-control panel.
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
  const [showDevices, setShowDevices] = useState(false);
  const [devices, setDevices] = useState({ audioinput: [], videoinput: [], audiooutput: [] });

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
          const tile = {
            sid,
            identity: p?.identity,
            name: p?.name || p?.identity || 'Participant',
            element: payload.element,
          };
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
      if (event === 'reconnecting') {
        useCallStore.getState().setConnected(false);
        toast('Connection unstable — reconnecting…', 'info');
      }
      if (event === 'reconnected') {
        useCallStore.getState().setConnected(true);
        toast('Reconnected to call', 'success');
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

    rcManagerRef.current = createRemoteControlManager(room, signaling);

    const handleRCRequest = (data) => {
      setIncomingRCRequest({
        fromUserId: data.fromUserId,
        fromName: data.fromName,
        mode: data.mode,
        permissions: data.permissions,
        sessionId: data.sessionId,
      });
    };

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

    signaling.on?.('remote-control.request', handleRCRequest);
    signaling.on?.('remote-control.response', handleRCResponse);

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
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
  };

  const kind = activeCall.type === 'meeting' ? 'Meeting' : activeCall.type === 'video' ? 'Video call' : 'Voice call';
  const title = activeCall.peerName || (activeCall.type === 'meeting' ? 'Meeting' : kind);
  const totalParticipants = participantCount + 1;

  const hangUp = async () => {
    try {
      // Record the call end server-side so history shows correct status/duration.
      // Meetings are ended via their own status endpoint instead.
      if (activeCall.type !== 'meeting' && activeCall.callId) {
        callService.end(activeCall.callId).catch(() => {});
      } else if (activeCall.type === 'meeting' && activeCall.callId) {
        callService.updateMeetingStatus(activeCall.callId, 'ENDED').catch(() => {});
      }
      await mediaService.leaveCall();
    } finally {
      useCallStore.getState().endCall();
    }
  };

  const requestControl = async () => {
    const remoteList = Array.from(mediaService.getRoom()?.remoteParticipants?.values() || []);
    const peerId =
      tiles[0]?.identity ||
      remoteList[0]?.identity ||
      activeCall.peerId;
    if (!peerId) {
      toast('Wait for the other participant to join before requesting control', 'info');
      return;
    }
    if (!rcManagerRef.current) {
      toast('Call connection is still initializing', 'info');
      return;
    }
    toast('Requesting remote control...', 'info');
    try {
      await rcManagerRef.current.requestControl(peerId, 'mouse-only');
    } catch (e) {
      toast(e?.message || 'Remote control request was not accepted', 'warning');
    }
  };

  const grantControl = async (override = null) => {
    const req = override || incomingRCRequest;
    if (req && rcManagerRef.current?.acceptControl) {
      try {
        await rcManagerRef.current.acceptControl({
          sessionId: req.sessionId,
          controllerId: req.fromUserId,
          mode: req.mode,
          permissions: req.permissions,
        });
        setIncomingRCRequest(null);
        toast('Remote control granted', 'success');
      } catch (e) {
        toast(e.message || 'Could not accept control request', 'error');
      }
    }
  };

  const denyControl = (req) => {
    if (req) {
      const signaling = mediaService.getSignaling?.() || window.vybeSignaling;
      signaling?.sendRemoteControlDeny?.(req.fromUserId, req.sessionId, 'Denied by user');
    }
    setIncomingRCRequest(null);
  };

  const participants = [
    { sid: 'local', name: `${title} (You)`, isLocal: true },
    ...tiles.map((t) => ({ sid: t.sid, name: t.name, isLocal: false }))
  ];

  return (
    <>
      <div className="fixed inset-0 z-50 flex bg-background">
        {/* Main Immersive Calling Canvas */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Meeting Top Bar */}
          <header className="z-10 flex h-16 shrink-0 items-center justify-between border-b border-border bg-background/90 px-6 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-500' : 'animate-pulse bg-red-500'}`} />
                <h2 className="text-sm font-bold tracking-tight text-foreground">{title}</h2>
              </div>
              <span className="h-4 w-px bg-border" />
              <p className="font-mono text-xs text-muted-foreground">{fmt(elapsed)}</p>
              <span className="h-4 w-px bg-border" />
              <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                <ShieldCheck size={12} />
                {connected ? 'Secure WebRTC Direct' : 'Connecting…'}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {connected && <NetworkQualityIndicator />}
              {!connected && <Spinner />}
              <span className="rounded border border-border bg-accent px-2 py-0.5 font-mono text-[10px] text-foreground">
                {totalParticipants} Active
              </span>
            </div>
          </header>

          {/* Participant Video Grid */}
          <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 content-center gap-4 overflow-y-auto p-6 md:grid-cols-2">
            {/* Local tile */}
            <div className={`relative aspect-video overflow-hidden rounded-xl border bg-muted shadow-2xl ${connected ? 'border-primary' : 'border-border'}`}>
              {videoOff ? (
                <div className="flex h-full flex-col items-center justify-center gap-2">
                  <Avatar name="You" size={72} />
                  <span className="text-xs text-muted-foreground">Camera off</span>
                </div>
              ) : (
                <video ref={localRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              )}
              <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1 text-[11px] backdrop-blur-md">
                <Activity size={12} className={connected ? 'animate-pulse text-primary' : 'text-muted-foreground'} />
                <span className="font-semibold text-foreground">{title} (You)</span>
              </div>
              <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border border-border bg-background/60 p-2 backdrop-blur-md">
                {muted ? <MicOff size={12} className="text-muted-foreground" /> : <Mic size={12} className="text-primary" />}
                {videoOff ? <VideoOff size={12} className="text-muted-foreground" /> : <Video size={12} className="text-primary" />}
              </div>
            </div>

            {/* Remote tiles */}
            {tiles.map((t) => (
              <div key={t.sid} className="relative aspect-video overflow-hidden rounded-xl border border-border bg-muted shadow-lg">
                <div
                  ref={(node) => {
                    if (node && t.element && t.element.parentNode !== node) node.appendChild(t.element);
                  }}
                  className="h-full w-full"
                />
                <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1 text-[11px] backdrop-blur-md">
                  <span className="font-medium text-muted-foreground">{t.name}</span>
                </div>
              </div>
            ))}

            {tiles.length === 0 && connected && (
              <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border border-border bg-muted md:col-span-2">
                <Spinner />
                <p className="text-sm text-muted-foreground">Waiting for the other side…</p>
              </div>
            )}
          </div>

          {/* Floating Video Control Bar */}
          <div className="z-10 flex shrink-0 flex-col items-center justify-between gap-4 border-t border-border bg-secondary/80 px-6 py-5 backdrop-blur-md md:flex-row">
            {/* Left side: call info */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <Video size={18} className="text-foreground" />
                <div>
                  <p className="font-mono text-[10px] text-muted-foreground uppercase">Call Type</p>
                  <p className="font-medium text-foreground">{kind}</p>
                </div>
              </div>
              <span className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2">
                <Monitor size={18} className="text-foreground" />
                <div>
                  <p className="font-mono text-[10px] text-muted-foreground uppercase">Screen Share</p>
                  <p className="font-medium text-foreground">{screenShare ? 'Active' : 'Off'}</p>
                </div>
              </div>
            </div>

            {/* Center: Call Actions */}
            <div className="relative flex items-center gap-3">
              <button
                onClick={async () => {
                  const m = await mediaService.toggleMute();
                  toast(m ? 'You are muted' : 'Microphone on', 'info');
                }}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                  muted ? 'bg-destructive text-destructive-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
                }`}
                title={muted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {muted ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
              {activeCall.type !== 'audio' && (
                <button
                  onClick={() => mediaService.toggleVideo()}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                    videoOff ? 'bg-destructive text-destructive-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
                  }`}
                  title={videoOff ? 'Start Video' : 'Stop Video'}
                >
                  {videoOff ? <VideoOff size={20} /> : <Video size={20} />}
                </button>
              )}
              <button
                onClick={() => {
                  if (screenShare) {
                    mediaService.toggleScreenShare();
                    toast('Screen share stopped', 'info');
                  } else {
                    useCallStore.getState().setShowScreenShareControls(true);
                  }
                }}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                  screenShare ? 'bg-primary text-primary-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
                }`}
                title={screenShare ? 'Stop sharing' : 'Share Screen'}
              >
                <Monitor size={20} />
              </button>
              {/* Remote Control */}
              {activeCall.type !== 'audio' && (
                <button
                  onClick={() => {
                    if (rcSession?.isController || rcSession?.isTarget) {
                      rcManagerRef.current?.stopControl();
                    } else {
                      requestControl();
                    }
                  }}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                    rcSession ? 'bg-primary text-primary-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
                  }`}
                  title={rcSession ? 'Stop remote control' : 'Request remote control'}
                >
                  <MonitorCog size={20} />
                </button>
              )}
              <button
                onClick={async () => {
                  setShowDevices((v) => !v);
                  try {
                    setDevices(await mediaService.listMediaDevices());
                  } catch {
                    /* device enumeration unavailable */
                  }
                }}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                  showDevices ? 'bg-primary text-primary-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
                }`}
                title="Audio & video devices"
              >
                <SlidersHorizontal size={20} />
              </button>
              <button
                onClick={() => useCallStore.getState().setShowScreenShareControls(true)}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-foreground transition-all duration-200 hover:bg-zinc-800"
                title="Call options"
              >
                <Settings2 size={20} />
              </button>
              <button
                onClick={hangUp}
                className="flex h-12 w-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-all duration-200 hover:opacity-90"
                title="End Call"
              >
                <PhoneOff size={22} />
              </button>

              {/* Device picker popover */}
              {showDevices && (
                <div className="absolute bottom-16 left-1/2 z-30 w-64 -translate-x-1/2 space-y-3 rounded-xl border border-border bg-card p-4 shadow-2xl">
                  {[
                    { kind: 'audioinput', label: 'Microphone' },
                    { kind: 'videoinput', label: 'Camera' },
                    { kind: 'audiooutput', label: 'Speaker' }
                  ].map(({ kind, label }) => (
                    <label key={kind} className="block">
                      <span className="mb-1 block font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) mediaService.switchDevice(kind, e.target.value);
                          e.target.value = '';
                        }}
                        className="w-full rounded-md border border-border bg-input px-2 py-1.5 text-[11px] text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                      >
                        <option value="">Default device</option>
                        {devices[kind].map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || `${label} ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {devices.audioinput.length === 0 && (
                    <p className="text-[10px] text-muted-foreground">No devices found — check browser permissions.</p>
                  )}
                </div>
              )}
            </div>

            {/* Right side: Connection Status */}
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="font-mono text-[10px] text-muted-foreground uppercase">Participants</p>
                <p className="text-xs font-bold text-foreground">{totalParticipants}</p>
              </div>
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'}`} />
            </div>
          </div>
        </main>

        {/* Right Panel: Participants & Remote Control */}
        <aside className="hidden w-80 shrink-0 flex-col border-l border-border bg-secondary lg:flex">
          <div className="flex items-center justify-between border-b border-border p-4">
            <h3 className="font-heading text-xs font-bold tracking-wider text-muted-foreground uppercase">
              Meeting Panel
            </h3>
            <span className="rounded border border-border bg-accent px-2 py-0.5 font-mono text-[10px] text-foreground">
              {totalParticipants} Active
            </span>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto p-4">
            {/* Participants List */}
            <div className="space-y-3">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <span>Participants</span>
              </h4>
              <div className="space-y-2">
                {participants.map((p) => (
                  <div key={p.sid} className="flex items-center justify-between rounded border border-border bg-background p-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar name={p.name} size={24} />
                      <p className="truncate text-xs font-medium text-foreground">{p.name}</p>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      {p.isLocal ? (
                        <>
                          {muted ? <MicOff size={12} className="text-muted-foreground" /> : <Mic size={12} className="text-foreground" />}
                          {videoOff ? <VideoOff size={12} className="text-muted-foreground" /> : <Video size={12} className="text-foreground" />}
                        </>
                      ) : (
                        <>
                          <Mic size={12} className="text-foreground" />
                          <Video size={12} className="text-foreground" />
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Remote Desk Control */}
            {activeCall.type !== 'audio' && (
              <div className="space-y-2 rounded border border-border bg-accent p-3">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Monitor size={14} className="text-primary" />
                  <span>Remote Desk Control</span>
                </h4>
                <p className="text-[10px] leading-relaxed text-accent-foreground">
                  Request or grant interactive control of the shared workspace with secure sandbox
                  permissions.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={requestControl}
                    disabled={!!rcSession || !!incomingRCRequest}
                    className="flex-1 rounded border border-border bg-zinc-800 px-2 py-1.5 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-700 disabled:opacity-40"
                  >
                    Request Control
                  </button>
                  <button
                    onClick={grantControl}
                    disabled={!incomingRCRequest}
                    className="flex-1 rounded bg-primary px-2 py-1.5 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    {incomingRCRequest ? 'Grant Control' : 'No Pending Request'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <ScreenShareModal />
      <RemoteControlIndicator
        session={rcSession}
        onRevoke={() => rcManagerRef.current?.stopControl()}
        onChangeMode={(mode) => {
          if (rcManagerRef.current?.session) {
            toast(`Mode changed to ${mode}`, 'info');
          }
        }}
      />
      <RemoteControlRequestModal onAccept={grantControl} onDeny={denyControl} />
    </>
  );
}
