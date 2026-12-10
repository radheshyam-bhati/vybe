import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  Settings2,
  PhoneOff,
  MonitorCog,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  Maximize2,
  Minimize2,
  Crown,
  X,
} from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
import { useAuthStore } from '../../store/authStore.js';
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
import DeviceSettingsDrawer from './DeviceSettingsDrawer.jsx';
import InvitePeopleModal from './InvitePeopleModal.jsx';

function VideoElementHost({ element, className = '', muted = false }) {
  const hostRef = useRef(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !element) return;
    host.innerHTML = '';
    element.className = className;
    element.playsInline = true;
    element.autoplay = true;
    if (muted) element.muted = true;
    host.appendChild(element);
    return () => {
      if (host.contains(element)) host.removeChild(element);
    };
  }, [element, className, muted]);
  return <div ref={hostRef} className="h-full w-full" />;
}

export default function CallPanel() {
  const activeCall = useCallStore((s) => s.activeCall);
  const connected = useCallStore((s) => s.connected);
  const muted = useCallStore((s) => s.muted);
  const videoOff = useCallStore((s) => s.videoOff);
  const screenShare = useCallStore((s) => s.screenShare);
  const participantCount = useCallStore((s) => s.participantCount);
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);

  const localRef = useRef(null);
  const stageRef = useRef(null);
  const [cameraElements, setCameraElements] = useState(() => new Map()); // sid -> HTMLVideoElement
  const [screenShares, setScreenShares] = useState([]); // [{ sid, name, element, isLocal }]
  const [participants, setParticipants] = useState(() => mediaService.getParticipantSnapshots());
  const [elapsed, setElapsed] = useState(0);
  const [showDevices, setShowDevices] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showParticipants, setShowParticipants] = useState(true);
  const [confirmEndAll, setConfirmEndAll] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [meetingMeta, setMeetingMeta] = useState({ creatorId: null, joinUrl: null });

  // Remote control
  const rcManagerRef = useRef(null);
  const rcSession = useCallStore((s) => s.remoteControlSession);
  const incomingRCRequest = useCallStore((s) => s.incomingRemoteControlRequest);
  const setRCSession = useCallStore((s) => s.setRemoteControlSession);
  const clearRCSession = useCallStore((s) => s.clearRemoteControlSession);
  const setIncomingRCRequest = useCallStore((s) => s.setIncomingRemoteControlRequest);

  // Hydrate meeting metadata (creatorId, joinUrl) if not already on activeCall
  useEffect(() => {
    if (!activeCall || activeCall.type !== 'meeting' || !activeCall.callId) {
      setMeetingMeta({ creatorId: null, joinUrl: null });
      return;
    }
    if (activeCall.creatorId && activeCall.joinUrl) {
      setMeetingMeta({ creatorId: activeCall.creatorId, joinUrl: activeCall.joinUrl });
      return;
    }
    let cancelled = false;
    callService
      .getMeeting(activeCall.callId)
      .then((m) => {
        if (!cancelled && m) {
          setMeetingMeta({ creatorId: m.creatorId || null, joinUrl: m.joinUrl || null });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeCall?.callId, activeCall?.type, activeCall?.creatorId, activeCall?.joinUrl]);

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
        setParticipants(mediaService.getParticipantSnapshots());
      }
      if (event === 'participants-changed') {
        setParticipants(payload?.participants || []);
        if (typeof payload?.remoteCount === 'number') {
          useCallStore.getState().setParticipantCount(payload.remoteCount);
        }
      }
      if (event === 'track-subscribed') {
        const sid = payload.participant?.sid || payload.participant?.identity;
        const name = payload.participant?.name || payload.participant?.identity || 'Participant';
        if (payload.source === 'screen_share') {
          setScreenShares((prev) => [
            ...prev.filter((s) => s.sid !== sid),
            { sid, name, element: payload.element, isLocal: false },
          ]);
        } else if (payload.kind === 'video') {
          setCameraElements((prev) => {
            const next = new Map(prev);
            next.set(sid, payload.element);
            return next;
          });
        }
      }
      if (event === 'track-unsubscribed') {
        const sid = payload.participant?.sid || payload.participant?.identity;
        if (payload.source === 'screen_share') {
          setScreenShares((prev) => prev.filter((s) => s.sid !== sid));
        } else if (payload.kind === 'video') {
          setCameraElements((prev) => {
            const next = new Map(prev);
            next.delete(sid);
            return next;
          });
        }
      }
      if (event === 'local-track-published' && payload.source === 'screen_share') {
        setScreenShares((prev) => [
          ...prev.filter((s) => !s.isLocal),
          { sid: 'local-screen', name: 'You (Screen)', element: payload.element, isLocal: true },
        ]);
      }
      if (event === 'local-track-unpublished' && payload.source === 'screen_share') {
        setScreenShares((prev) => prev.filter((s) => !s.isLocal));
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
  }, [toast]);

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
  }, [connected, setIncomingRCRequest, setRCSession, clearRCSession, toast]);

  // Attach local camera video when video is on
  useEffect(() => {
    if (!localRef.current) return;
    const r = mediaService.getRoom();
    const pub = r?.localParticipant?.getTrackPublication('camera');
    if (pub?.track && !videoOff) {
      pub.track.attach(localRef.current);
    }
    return () => {
      pub?.track?.detach(localRef.current);
    };
  }, [videoOff, connected]);

  // Tear the media room down if this panel unmounts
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

  const isMeeting = activeCall.type === 'meeting';
  const creatorId = activeCall.creatorId || meetingMeta.creatorId;
  const joinUrl = activeCall.joinUrl || meetingMeta.joinUrl;
  const isHost = isMeeting && !!user?.id && !!creatorId && String(creatorId) === String(user.id);
  const kind = isMeeting ? 'Meeting' : activeCall.type === 'video' ? 'Video call' : 'Voice call';
  const title = activeCall.peerName || (isMeeting ? 'Meeting' : kind);
  const remoteParticipants = participants.filter((p) => !p.isLocal);
  const totalParticipants = Math.max(participants.length, participantCount + 1);
  const activeScreenShare = screenShares[0] || null;

  // Leave Call: disconnects ONLY the local user (never ends a multi-user meeting for others)
  const leaveCallOnly = async () => {
    try {
      if (!isMeeting && activeCall.callId) {
        callService.end(activeCall.callId).catch(() => {});
      }
      await mediaService.leaveCall();
    } finally {
      useCallStore.getState().endCall();
    }
  };

  // End Meeting for All: host-only action after confirmation
  const endMeetingForAll = async () => {
    setConfirmEndAll(false);
    try {
      if (isMeeting && activeCall.callId) {
        await callService.updateMeetingStatus(activeCall.callId, 'ENDED').catch(() => {});
      }
      await mediaService.leaveCall();
      toast('Meeting ended for all participants', 'info');
    } finally {
      useCallStore.getState().endCall();
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageRef.current) {
        await stageRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // fullscreen blocked or unsupported
    }
  };

  const requestControl = async () => {
    const remoteList = Array.from(mediaService.getRoom()?.remoteParticipants?.values() || []);
    const peerId = remoteParticipants[0]?.identity || remoteList[0]?.identity || activeCall.peerId;
    if (!peerId) {
      toast('Wait for another participant to join before requesting control', 'info');
      return;
    }
    if (!rcManagerRef.current) {
      toast('Call connection is still initializing', 'info');
      return;
    }
    toast('Requesting remote control…', 'info');
    try {
      await rcManagerRef.current.requestControl(peerId, 'mouse-only');
    } catch (e) {
      toast(e?.message || 'Remote control request was not accepted', 'warning');
    }
  };

  const grantControl = async (mode, permissions) => {
    if (!incomingRCRequest || !rcManagerRef.current) return;
    try {
      await rcManagerRef.current.grantControl(incomingRCRequest.fromUserId, mode, permissions);
      setIncomingRCRequest(null);
      toast(`Granted ${mode} control to ${incomingRCRequest.fromName}`, 'success');
    } catch (e) {
      toast(e?.message || 'Could not grant remote control', 'error');
    }
  };

  const denyControl = () => {
    if (!incomingRCRequest || !rcManagerRef.current) return;
    rcManagerRef.current.denyControl(incomingRCRequest.fromUserId, 'User declined');
    setIncomingRCRequest(null);
    toast('Remote control request declined', 'info');
  };

  const endControlSession = () => {
    rcManagerRef.current?.stopControl();
    clearRCSession();
    toast('Remote control ended', 'info');
  };

  const gridColsClass =
    remoteParticipants.length === 0
      ? 'grid-cols-1 max-w-3xl mx-auto'
      : remoteParticipants.length === 1
      ? 'grid-cols-1 md:grid-cols-2'
      : remoteParticipants.length <= 3
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-2 lg:grid-cols-3';

  return (
    <div ref={stageRef} className="fixed inset-0 z-40 flex flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Video size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-heading text-sm font-semibold">{title}</h2>
              {isHost && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-500">
                  <Crown size={10} /> Host
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              {connected ? `${kind} · ${fmt(elapsed)}` : 'Connecting…'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <NetworkQualityIndicator />
          {screenShare && (
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-500 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Sharing screen
            </span>
          )}
          <span className="hidden items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground md:inline-flex">
            <ShieldCheck size={12} className="text-emerald-500" />
            Encrypted
          </span>
          <button
            onClick={toggleFullscreen}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-w-0 flex-1 flex-col bg-zinc-950/95">
          {/* Connecting banner */}
          {!connected && (
            <div className="flex items-center justify-center gap-2 border-b border-border/40 bg-zinc-900/90 px-4 py-2 text-xs text-zinc-200">
              <Spinner size={14} />
              <span>Connecting to real-time media room…</span>
            </div>
          )}

          {/* Video / Screen Share Stage */}
          <div className="relative flex-1 overflow-y-auto p-3 sm:p-5">
            {activeScreenShare ? (
              <div className="flex h-full flex-col gap-3 lg:flex-row">
                {/* Primary screen share stage */}
                <div className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-black">
                  <VideoElementHost
                    element={activeScreenShare.element}
                    muted={activeScreenShare.isLocal}
                    className="h-full w-full object-contain"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-black/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                    <Monitor size={13} className="text-emerald-400" />
                    <span>{activeScreenShare.name}</span>
                  </div>
                </div>

                {/* Participant filmstrip */}
                <div className="flex shrink-0 gap-2.5 overflow-x-auto lg:w-56 lg:flex-col lg:overflow-y-auto">
                  {/* Local self tile */}
                  <div className="relative aspect-video w-44 shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 lg:w-full">
                    {!videoOff ? (
                      <video ref={localRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Avatar name={user?.displayName || 'You'} src={user?.avatarUrl} size="md" />
                      </div>
                    )}
                    <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-white">
                      <span>You</span>
                      {muted && <MicOff size={11} className="text-red-400" />}
                    </div>
                  </div>
                  {remoteParticipants.map((p) => {
                    const el = cameraElements.get(p.sid);
                    return (
                      <div
                        key={p.sid}
                        className={`relative aspect-video w-44 shrink-0 overflow-hidden rounded-xl border bg-zinc-900 lg:w-full ${
                          p.isSpeaking ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-zinc-800'
                        }`}
                      >
                        {el && p.videoEnabled ? (
                          <VideoElementHost element={el} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Avatar name={p.name} size="md" />
                          </div>
                        )}
                        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-white">
                          <span className="max-w-[100px] truncate">{p.name}</span>
                          {!p.audioEnabled && <MicOff size={11} className="text-red-400" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Standard responsive video grid */
              <div className={`grid h-full auto-rows-fr gap-3 sm:gap-4 ${gridColsClass}`}>
                {remoteParticipants.length === 0 ? (
                  <div className="relative flex min-h-[280px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 text-center">
                    {!videoOff ? (
                      <video
                        ref={localRef}
                        autoPlay
                        muted
                        playsInline
                        className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-85"
                      />
                    ) : null}
                    <div className="relative z-10 flex flex-col items-center gap-3 rounded-2xl bg-black/55 px-6 py-5 backdrop-blur-md">
                      <Avatar name={user?.displayName || activeCall.peerName || 'You'} src={user?.avatarUrl} size="xl" />
                      <div>
                        <p className="font-heading text-sm font-semibold text-white">
                          {connected ? 'Waiting for others to join…' : 'Joining room…'}
                        </p>
                        <p className="mt-1 text-xs text-zinc-300">
                          {isMeeting
                            ? 'Share the meeting link using Invite People below.'
                            : 'Ringing participant…'}
                        </p>
                      </div>
                      {isMeeting && (
                        <button
                          onClick={() => setShowInviteModal(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                        >
                          <UserPlus size={14} />
                          <span>Invite People</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {remoteParticipants.map((p) => {
                      const el = cameraElements.get(p.sid);
                      return (
                        <div
                          key={p.sid}
                          className={`relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border bg-zinc-900 transition-all ${
                            p.isSpeaking ? 'border-emerald-500 ring-2 ring-emerald-500/35' : 'border-zinc-800'
                          }`}
                        >
                          {el && p.videoEnabled ? (
                            <VideoElementHost element={el} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex flex-col items-center gap-3">
                              <Avatar name={p.name} size="xl" />
                              <span className="text-xs font-medium text-zinc-300">Camera off</span>
                            </div>
                          )}
                          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                            <span>{p.name}</span>
                            {!p.audioEnabled && <MicOff size={12} className="text-red-400" />}
                          </div>
                        </div>
                      );
                    })}

                    {/* Floating Local Self Preview when remote participants are present */}
                    <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 md:min-h-[200px]">
                      {!videoOff ? (
                        <video ref={localRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                      ) : (
                        <div className="flex flex-col items-center gap-2">
                          <Avatar name={user?.displayName || 'You'} src={user?.avatarUrl} size="lg" />
                          <span className="text-xs text-zinc-400">Your camera is off</span>
                        </div>
                      )}
                      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                        <span>You</span>
                        {muted && <MicOff size={12} className="text-red-400" />}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Active Remote Control Overlay */}
            {rcSession && (
              <div className="pointer-events-auto absolute top-4 right-4 z-20">
                <RemoteControlIndicator session={rcSession} onStop={endControlSession} />
              </div>
            )}
          </div>

          {/* Host Confirmation Bar for End Meeting for All */}
          {confirmEndAll && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs">
              <span className="font-medium text-foreground">
                End this meeting for all {totalParticipants} participants?
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConfirmEndAll(false)}
                  className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  onClick={endMeetingForAll}
                  className="rounded-lg bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:opacity-90"
                >
                  End for All
                </button>
              </div>
            </div>
          )}

          {/* Clean In-Call Control Bar */}
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 sm:px-6">
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'}`} />
              <span>{connected ? 'Live' : 'Connecting'}</span>
            </div>

            <div className="mx-auto flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
              <button
                onClick={() => mediaService.toggleMute()}
                className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  muted
                    ? 'bg-destructive text-destructive-foreground'
                    : 'bg-secondary text-foreground hover:bg-accent'
                }`}
                title={muted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {muted ? <MicOff size={18} /> : <Mic size={18} />}
                <span className="hidden md:inline">{muted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                onClick={() => mediaService.toggleVideo()}
                className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  videoOff
                    ? 'bg-destructive text-destructive-foreground'
                    : 'bg-secondary text-foreground hover:bg-accent'
                }`}
                title={videoOff ? 'Turn camera on' : 'Turn camera off'}
              >
                {videoOff ? <VideoOff size={18} /> : <Video size={18} />}
                <span className="hidden md:inline">{videoOff ? 'Start Video' : 'Stop Video'}</span>
              </button>

              <button
                onClick={() => mediaService.toggleScreenShare()}
                className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  screenShare
                    ? 'bg-emerald-600 text-white'
                    : 'bg-secondary text-foreground hover:bg-accent'
                }`}
                title={screenShare ? 'Stop screen share' : 'Share screen'}
              >
                {screenShare ? <MonitorOff size={18} /> : <Monitor size={18} />}
                <span className="hidden md:inline">{screenShare ? 'Stop Share' : 'Share'}</span>
              </button>

              <button
                onClick={() => setShowInviteModal(true)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-secondary px-4 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                title="Invite people"
              >
                <UserPlus size={18} />
                <span className="hidden md:inline">Invite</span>
              </button>

              <button
                onClick={() => setShowParticipants((v) => !v)}
                className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  showParticipants
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-secondary text-foreground hover:bg-accent'
                }`}
                title="Participants & controls"
              >
                <Users size={18} />
                <span className="text-xs font-semibold">{totalParticipants}</span>
              </button>

              <button
                onClick={() => setShowDevices(true)}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                  showDevices
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-secondary text-foreground hover:bg-accent'
                }`}
                title="Audio & video devices"
              >
                <SlidersHorizontal size={18} />
              </button>

              <button
                onClick={() => useCallStore.getState().setShowScreenShareControls(true)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-foreground transition-colors hover:bg-accent"
                title="Share quality & options"
              >
                <Settings2 size={18} />
              </button>

              <button
                onClick={leaveCallOnly}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-destructive px-4 text-xs font-semibold text-destructive-foreground transition-opacity hover:opacity-90"
                title={isMeeting ? 'Leave meeting' : 'End call'}
              >
                <PhoneOff size={18} />
                <span className="hidden sm:inline">{isMeeting ? 'Leave' : 'End'}</span>
              </button>

              {isHost && (
                <button
                  onClick={() => setConfirmEndAll(true)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-destructive/50 bg-destructive/15 px-3.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground"
                  title="End meeting for all participants"
                >
                  <span>End All</span>
                </button>
              )}
            </div>

            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span>{totalParticipants} in room</span>
            </div>
          </footer>
        </main>

        {/* Right Panel: Participants & Remote Control */}
        {showParticipants && (
          <aside className="fixed inset-y-14 right-0 z-30 flex w-80 flex-col border-l border-border bg-card shadow-2xl lg:static lg:inset-auto lg:z-auto lg:shadow-none">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2">
                <h3 className="font-heading text-xs font-bold tracking-wider text-muted-foreground uppercase">
                  Participants
                </h3>
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                  {totalParticipants}
                </span>
              </div>
              <button
                onClick={() => setShowParticipants(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
                title="Close panel"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              <div className="space-y-2">
                {participants.map((p) => (
                  <div
                    key={p.sid}
                    className={`flex items-center justify-between rounded-xl border p-2.5 transition-colors ${
                      p.isSpeaking
                        ? 'border-emerald-500/60 bg-emerald-500/5'
                        : 'border-border bg-background'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={p.name} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-foreground">
                            {p.isLocal ? `${p.name} (You)` : p.name}
                          </span>
                          {p.isLocal && isHost && (
                            <Crown size={11} className="shrink-0 text-amber-500" title="Host" />
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground">
                          {p.isSpeaking ? 'Speaking' : p.screenSharing ? 'Sharing screen' : 'Connected'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      {p.audioEnabled ? (
                        <Mic size={13} className="text-emerald-500" />
                      ) : (
                        <MicOff size={13} className="text-destructive" />
                      )}
                      {p.videoEnabled ? (
                        <Video size={13} className="text-foreground" />
                      ) : (
                        <VideoOff size={13} className="text-muted-foreground/60" />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Remote Control Section */}
              <div className="space-y-3 border-t border-border pt-4">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <MonitorCog size={14} className="text-primary" />
                  <span>Remote Desktop Control</span>
                </h4>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Request permission to assist a participant. Control starts only after explicit approval and can be stopped anytime.
                </p>
                {rcSession ? (
                  <button
                    onClick={endControlSession}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-destructive/15 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/25"
                  >
                    <MonitorCog size={14} />
                    <span>Stop Control ({rcSession.mode})</span>
                  </button>
                ) : (
                  <button
                    onClick={requestControl}
                    disabled={remoteParticipants.length === 0}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <MonitorCog size={14} />
                    <span>Request Remote Control</span>
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Modals & Drawers */}
      <DeviceSettingsDrawer open={showDevices} onClose={() => setShowDevices(false)} />
      <InvitePeopleModal
        open={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        meetingId={isMeeting ? activeCall.callId : null}
        meetingTitle={title}
        joinUrl={joinUrl}
        isHost={isHost}
        onJoinUrlUpdated={(newUrl) => setMeetingMeta((m) => ({ ...m, joinUrl: newUrl }))}
      />
      <ScreenShareModal />
      <RemoteControlRequestModal
        request={incomingRCRequest}
        onAccept={grantControl}
        onDeny={denyControl}
      />
    </div>
  );
}
