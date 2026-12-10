import { useEffect, useRef, useState, useCallback } from 'react';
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
  PanelRightClose,
  PanelRightOpen,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  LayoutGrid,
  Presentation,
  Eye,
  EyeOff,
  Signal,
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

function ConnectionBadge({ quality }) {
  if (quality == null) return null;
  // LiveKit ConnectionQuality: 0=Unknown, 1=Poor, 2=Good, 3=Excellent (or enum)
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

const PREF_KEY = (callId) => `vybe.meeting.ui.${callId || 'default'}`;

function loadUiPrefs(callId) {
  try {
    const raw = sessionStorage.getItem(PREF_KEY(callId));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function CallPanel() {
  const activeCall = useCallStore((s) => s.activeCall);
  const connected = useCallStore((s) => s.connected);
  const muted = useCallStore((s) => s.muted);
  const videoOff = useCallStore((s) => s.videoOff);
  const screenShare = useCallStore((s) => s.screenShare);
  const participantCount = useCallStore((s) => s.participantCount);
  const showScreenShareControls = useCallStore((s) => s.showScreenShareControls);
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);

  const localRef = useRef(null);
  const stageRef = useRef(null);
  const autoHideTimerRef = useRef(null);
  const preImmersivePrefsRef = useRef({ sidebarVisible: true, toolbarVisible: true });

  const [cameraElements, setCameraElements] = useState(() => new Map());
  const [screenShares, setScreenShares] = useState([]);
  const [participants, setParticipants] = useState(() => mediaService.getParticipantSnapshots());
  const [elapsed, setElapsed] = useState(0);

  // Independent UI visibility states
  const [sidebarVisible, setSidebarVisible] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return false;
    return loadUiPrefs(activeCall?.callId)?.sidebarVisible ?? true;
  });
  const [toolbarVisible, setToolbarVisible] = useState(
    () => loadUiPrefs(activeCall?.callId)?.toolbarVisible ?? true
  );
  const [autoHideEnabled, setAutoHideEnabled] = useState(
    () => loadUiPrefs(activeCall?.callId)?.autoHideEnabled ?? false
  );
  const [autoHidden, setAutoHidden] = useState(false);

  // Presentation layout controls
  const [viewModeOverride, setViewModeOverride] = useState('auto'); // 'auto' | 'grid'
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [presentationExpanded, setPresentationExpanded] = useState(false);
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Modals & Drawers
  const [showDevices, setShowDevices] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [confirmEndAll, setConfirmEndAll] = useState(false);
  const [meetingMeta, setMeetingMeta] = useState({ creatorId: null, joinUrl: null });

  // Remote control
  const rcManagerRef = useRef(null);
  const rcSession = useCallStore((s) => s.remoteControlSession);
  const incomingRCRequest = useCallStore((s) => s.incomingRemoteControlRequest);
  const setRCSession = useCallStore((s) => s.setRemoteControlSession);
  const clearRCSession = useCallStore((s) => s.clearRemoteControlSession);
  const setIncomingRCRequest = useCallStore((s) => s.setIncomingRemoteControlRequest);

  // Persist UI preferences for the active meeting
  useEffect(() => {
    if (!activeCall?.callId) return;
    try {
      sessionStorage.setItem(
        PREF_KEY(activeCall.callId),
        JSON.stringify({ sidebarVisible, toolbarVisible, autoHideEnabled })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [activeCall?.callId, sidebarVisible, toolbarVisible, autoHideEnabled]);

  // Hydrate meeting metadata (creatorId, joinUrl)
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

  // Auto-hide bottom toolbar on inactivity when enabled (never while dialogs/menus are open)
  const hasBlockingDialog =
    showDevices ||
    showInviteModal ||
    showMoreMenu ||
    confirmEndAll ||
    showScreenShareControls ||
    !!incomingRCRequest;

  const resetAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    setAutoHidden(false);
    if (!autoHideEnabled || !toolbarVisible || hasBlockingDialog) return;
    autoHideTimerRef.current = setTimeout(() => {
      setAutoHidden(true);
    }, 4000);
  }, [autoHideEnabled, toolbarVisible, hasBlockingDialog]);

  useEffect(() => {
    resetAutoHideTimer();
    return () => {
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    };
  }, [resetAutoHideTimer]);

  // Sync connected state if room already connected before CallPanel mounted
  useEffect(() => {
    const r = mediaService.getRoom();
    if (r && (r.state === 'connected' || mediaService.isInCall())) {
      useCallStore.getState().setConnected(true);
      setParticipants(mediaService.getParticipantSnapshots());
    }
  }, [activeCall?.callId]);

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
          setViewModeOverride('auto');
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
        setViewModeOverride('auto');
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

  // Reset presentation overrides cleanly when all screen shares end
  useEffect(() => {
    if (screenShares.length === 0) {
      setViewModeOverride('auto');
      setPresentationExpanded(false);
    }
  }, [screenShares.length]);

  // Initialize remote control manager and signaling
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
    const unsubEnded = rcManagerRef.current.on('session-ended', () => clearRCSession());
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

  const activeScreenShare = screenShares[0] || null;
  const isPresenting = !!activeScreenShare && viewModeOverride !== 'grid';
  const remoteParticipants = participants.filter((p) => !p.isLocal);

  // Re-attach local camera preview whenever layout mode changes (never drops track!)
  useEffect(() => {
    if (!localRef.current) return;
    const r = mediaService.getRoom();
    const pub = r?.localParticipant?.getTrackPublication('camera');
    if (pub?.track && !videoOff) {
      pub.track.attach(localRef.current);
    }
    return () => {
      if (localRef.current) pub?.track?.detach(localRef.current);
    };
  }, [videoOff, connected, isPresenting, showThumbnails, presentationExpanded, remoteParticipants.length]);

  // Tear the media room down only if CallPanel unmounts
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
  const totalParticipants = Math.max(participants.length, participantCount + 1);
  const effectiveToolbarVisible = toolbarVisible && !autoHidden && !immersiveMode;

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

  const toggleImmersiveMode = () => {
    if (!immersiveMode) {
      preImmersivePrefsRef.current = { sidebarVisible, toolbarVisible };
      setSidebarVisible(false);
      setToolbarVisible(false);
      setImmersiveMode(true);
    } else {
      setSidebarVisible(preImmersivePrefsRef.current.sidebarVisible);
      setToolbarVisible(preImmersivePrefsRef.current.toolbarVisible);
      setImmersiveMode(false);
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
      ? 'grid-cols-1 w-full h-full'
      : remoteParticipants.length === 1
      ? 'grid-cols-1 md:grid-cols-2 w-full h-full'
      : remoteParticipants.length <= 3
      ? 'grid-cols-1 sm:grid-cols-2 w-full h-full'
      : 'grid-cols-2 lg:grid-cols-3 w-full h-full';

  return (
    <div
      ref={stageRef}
      onMouseMove={resetAutoHideTimer}
      onTouchStart={resetAutoHideTimer}
      className="fixed inset-0 z-40 flex flex-col bg-zinc-50 text-zinc-900 dark:bg-[#0B0F17] dark:text-zinc-100"
    >
      {/* Top Meeting Header (hidden in immersive mode) */}
      {!immersiveMode && (
        <header className="flex h-13 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-white/10 dark:bg-[#111622]/90 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Video size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-heading text-sm font-semibold">{title}</h2>
                {isHost && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                    <Crown size={10} /> Host
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                {connected ? `${kind} · ${fmt(elapsed)}` : 'Connecting…'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <NetworkQualityIndicator />
            {activeScreenShare && (
              <button
                onClick={() =>
                  setViewModeOverride((m) => (m === 'grid' ? 'auto' : 'grid'))
                }
                className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-200 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 sm:inline-flex"
                title={isPresenting ? 'Switch to Grid View' : 'Switch to Presentation View'}
              >
                {isPresenting ? <LayoutGrid size={13} /> : <Presentation size={13} />}
                <span>{isPresenting ? 'Grid View' : 'Presentation'}</span>
              </button>
            )}
            <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-100/80 px-2.5 py-1 text-[11px] text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 md:inline-flex">
              <ShieldCheck size={12} className="text-emerald-500" />
              Encrypted
            </span>
            <button
              onClick={toggleFullscreen}
              className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              title={isFullscreen ? 'Exit browser fullscreen' : 'Browser fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            {/* Dedicated One-Click Right Sidebar Toggle */}
            <button
              onClick={() => setSidebarVisible((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                sidebarVisible
                  ? 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10'
              }`}
              title={sidebarVisible ? 'Hide participants sidebar' : 'Show participants sidebar'}
              aria-label={sidebarVisible ? 'Hide participants sidebar' : 'Show participants sidebar'}
            >
              {sidebarVisible ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
              <span className="hidden sm:inline">{totalParticipants}</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Video / Presentation Stage */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-zinc-100 dark:bg-[#0B0F17]">
          {!connected && (
            <div className="flex items-center justify-center gap-2 border-b border-zinc-200 bg-white/80 px-4 py-2 text-xs text-zinc-700 dark:border-white/10 dark:bg-[#131926] dark:text-zinc-200">
              <Spinner size={14} />
              <span>Connecting to real-time media room…</span>
            </div>
          )}

          {/* Stage Inner */}
          <div className={`relative flex min-h-0 flex-1 flex-col ${immersiveMode ? 'p-1.5' : 'p-2 sm:p-3'}`}>
            {isPresenting ? (
              /* ── INTELLIGENT PRESENTATION MODE ── */
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                {/* Top Horizontal Participant Thumbnail Strip */}
                {showThumbnails && !presentationExpanded && (
                  <div className="flex shrink-0 items-center gap-2.5 overflow-x-auto pb-1">
                    {/* Local tile */}
                    <div className="relative aspect-video h-20 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-900 shadow-xs dark:border-white/10 sm:h-24">
                      {!videoOff ? (
                        <video ref={localRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-800">
                          <Avatar name={user?.displayName || 'You'} src={user?.avatarUrl} size="sm" />
                        </div>
                      )}
                      <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                        <span className="truncate">You</span>
                        <span className="flex items-center gap-1">
                          {muted ? <MicOff size={10} className="text-red-400" /> : <Mic size={10} className="text-emerald-400" />}
                        </span>
                      </div>
                    </div>

                    {/* Remote participant thumbnails */}
                    {remoteParticipants.map((p) => {
                      const el = cameraElements.get(p.sid);
                      return (
                        <div
                          key={p.sid}
                          className={`relative aspect-video h-20 shrink-0 overflow-hidden rounded-xl border bg-zinc-900 shadow-xs transition-all sm:h-24 ${
                            p.isSpeaking
                              ? 'border-blue-500 ring-2 ring-blue-500/40'
                              : 'border-zinc-200 dark:border-white/10'
                          }`}
                        >
                          {el && p.videoEnabled ? (
                            <VideoElementHost element={el} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-zinc-800">
                              <Avatar name={p.name} size="sm" />
                            </div>
                          )}
                          <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                            <span className="max-w-[85px] truncate">{p.name}</span>
                            <span className="flex items-center gap-1">
                              {!p.audioEnabled && <MicOff size={10} className="text-red-400" />}
                              {!p.videoEnabled && <VideoOff size={10} className="text-zinc-400" />}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Primary Shared Screen Stage (75-85%+ of meeting stage, preserves aspect ratio) */}
                <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 shadow-lg dark:border-white/10">
                  <VideoElementHost
                    element={activeScreenShare.element}
                    muted={activeScreenShare.isLocal}
                    className="h-full w-full object-contain"
                  />

                  {/* Presenter badge */}
                  <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                    <Monitor size={13} className="text-emerald-400" />
                    <span>{activeScreenShare.name}</span>
                  </div>

                  {/* Non-intrusive Presentation View Controls */}
                  <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full border border-white/15 bg-black/70 p-1 text-white backdrop-blur-md">
                    <button
                      onClick={() => setPresentationExpanded((v) => !v)}
                      className="rounded-full p-1.5 transition-colors hover:bg-white/15"
                      title={presentationExpanded ? 'Minimize shared screen' : 'Expand shared screen'}
                    >
                      {presentationExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                    <button
                      onClick={() => setShowThumbnails((v) => !v)}
                      className="rounded-full p-1.5 transition-colors hover:bg-white/15"
                      title={showThumbnails ? 'Hide participant thumbnails' : 'Show participant thumbnails'}
                    >
                      {showThumbnails ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      onClick={() => setViewModeOverride('grid')}
                      className="rounded-full p-1.5 transition-colors hover:bg-white/15"
                      title="Return to grid view"
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      onClick={toggleImmersiveMode}
                      className="rounded-full p-1.5 transition-colors hover:bg-white/15"
                      title={immersiveMode ? 'Exit immersive presentation' : 'Immersive presentation mode'}
                    >
                      <Presentation size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* ── RESPONSIVE VIDEO GRID ── */
              <div className={`grid h-full w-full min-h-0 flex-1 auto-rows-fr gap-2.5 sm:gap-3 ${gridColsClass}`}>
                {remoteParticipants.length === 0 ? (
                  <div className="relative flex h-full w-full min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 shadow-sm dark:border-white/10">
                    {!videoOff ? (
                      <video
                        ref={localRef}
                        autoPlay
                        muted
                        playsInline
                        className="h-full w-full -scale-x-100 object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3">
                        <Avatar name={user?.displayName || activeCall.peerName || 'You'} src={user?.avatarUrl} size="xl" />
                        <span className="text-xs font-medium text-zinc-400">Your camera is off</span>
                      </div>
                    )}

                    {/* Show centered joining card ONLY while genuinely connecting */}
                    {!connected && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 backdrop-blur-xs">
                        <div className="flex items-center gap-2.5 rounded-2xl bg-black/75 px-5 py-3 text-xs font-medium text-white">
                          <Spinner size={15} />
                          <span>Joining room…</span>
                        </div>
                      </div>
                    )}

                    {/* Non-blocking corner status pill once connected (never covers face) */}
                    {connected && (
                      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-xs text-white backdrop-blur-md">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <span>{isMeeting ? 'Waiting for others to join' : 'Ringing…'}</span>
                        {isMeeting && (
                          <button
                            onClick={() => setShowInviteModal(true)}
                            className="ml-1 inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-blue-500"
                          >
                            <UserPlus size={11} />
                            <span>Invite</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Self name & mute badge */}
                    <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                      <span>You</span>
                      {muted && <MicOff size={12} className="text-red-400" />}
                    </div>
                  </div>
                ) : (
                  <>
                    {remoteParticipants.map((p) => {
                      const el = cameraElements.get(p.sid);
                      return (
                        <div
                          key={p.sid}
                          className={`relative flex h-full w-full min-h-[180px] items-center justify-center overflow-hidden rounded-2xl border bg-zinc-950 shadow-sm transition-all ${
                            p.isSpeaking
                              ? 'border-blue-500 ring-2 ring-blue-500/40'
                              : 'border-zinc-200 dark:border-white/10'
                          }`}
                        >
                          {el && p.videoEnabled ? (
                            <VideoElementHost element={el} className="h-full w-full object-contain" />
                          ) : (
                            <div className="flex flex-col items-center gap-2.5">
                              <Avatar name={p.name} size="xl" />
                              <span className="text-xs font-medium text-zinc-400">Camera off</span>
                            </div>
                          )}
                          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                            <span>{p.name}</span>
                            {!p.audioEnabled && <MicOff size={12} className="text-red-400" />}
                          </div>
                        </div>
                      );
                    })}

                    {/* Self Camera Tile */}
                    <div className="relative flex h-full w-full min-h-[180px] items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 shadow-sm dark:border-white/10">
                      {!videoOff ? (
                        <video ref={localRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-contain" />
                      ) : (
                        <div className="flex flex-col items-center gap-2">
                          <Avatar name={user?.displayName || 'You'} src={user?.avatarUrl} size="lg" />
                          <span className="text-xs text-zinc-400">Your camera is off</span>
                        </div>
                      )}
                      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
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
              <div className="pointer-events-auto absolute top-4 left-4 z-20">
                <RemoteControlIndicator session={rcSession} onStop={endControlSession} />
              </div>
            )}
          </div>

          {/* Host Confirmation Banner */}
          {confirmEndAll && (
            <div className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit max-w-[92vw] flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-white/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur-xl dark:bg-zinc-900/95">
              <span className="font-medium">
                End this meeting for all {totalParticipants} participants?
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConfirmEndAll(false)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:border-white/10 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  onClick={endMeetingForAll}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                >
                  End for All
                </button>
              </div>
            </div>
          )}

          {/* ── FLOATING PILL BOTTOM CONTROL BAR ── */}
          <div
            className={`pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3 transition-all duration-300 ${
              effectiveToolbarVisible
                ? 'translate-y-0 opacity-100'
                : 'pointer-events-none translate-y-6 opacity-0'
            }`}
          >
            <div className="pointer-events-auto relative flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 px-3 py-2 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-[#131926]/85 sm:gap-2 sm:px-4">
              {/* Microphone */}
              <button
                onClick={() => mediaService.toggleMute()}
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

              {/* Camera */}
              <button
                onClick={() => mediaService.toggleVideo()}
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

              {/* Screen Share */}
              <button
                onClick={() => mediaService.toggleScreenShare()}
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

              {/* Invite */}
              <button
                onClick={() => setShowInviteModal(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 text-xs font-medium text-zinc-900 transition-all hover:bg-zinc-200 active:scale-95 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
                title="Invite participants"
              >
                <UserPlus size={18} />
                <span className="hidden lg:inline">Invite</span>
              </button>

              {/* Participants Panel Toggle */}
              <button
                onClick={() => setSidebarVisible((v) => !v)}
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

              {/* More Settings Menu */}
              <div className="relative">
                <button
                  onClick={() => setShowMoreMenu((v) => !v)}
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
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowDevices(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                    >
                      <SlidersHorizontal size={14} className="text-blue-500" />
                      <span>Audio &amp; Video Devices</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        useCallStore.getState().setShowScreenShareControls(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                    >
                      <Settings2 size={14} className="text-blue-500" />
                      <span>Share Quality &amp; Options</span>
                    </button>
                    <button
                      onClick={() => {
                        setAutoHideEnabled((v) => !v);
                        setShowMoreMenu(false);
                      }}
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
                      onClick={() => {
                        setShowMoreMenu(false);
                        toggleImmersiveMode();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10"
                    >
                      <Presentation size={14} className="text-blue-500" />
                      <span>Immersive Presentation</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="mx-0.5 hidden h-6 w-px bg-zinc-200 dark:bg-white/10 sm:block" />

              {/* Leave Call */}
              <button
                onClick={leaveCallOnly}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition-all hover:bg-red-500 active:scale-95"
                title={isMeeting ? 'Leave meeting' : 'End call'}
              >
                <PhoneOff size={17} />
                <span className="hidden sm:inline">{isMeeting ? 'Leave' : 'End'}</span>
              </button>

              {/* Host-only End Meeting for All */}
              {isHost && (
                <button
                  onClick={() => setConfirmEndAll(true)}
                  className="inline-flex h-10 items-center rounded-full border border-red-500/40 bg-red-500/10 px-3 text-xs font-semibold text-red-600 transition-colors hover:bg-red-600 hover:text-white dark:text-red-400"
                  title="End meeting for all participants"
                >
                  End All
                </button>
              )}
            </div>
          </div>

          {/* Persistent Bottom Visibility Toggle (always accessible even when toolbar/immersive is hidden) */}
          <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2">
            {immersiveMode ? (
              <button
                onClick={toggleImmersiveMode}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all hover:bg-black/90"
                title="Show controls"
              >
                <Eye size={14} />
                <span>Show Controls</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setToolbarVisible((v) => !v);
                  setAutoHidden(false);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/85 text-zinc-700 shadow-lg backdrop-blur-md transition-all hover:bg-white dark:border-white/10 dark:bg-[#131926]/85 dark:text-zinc-200 dark:hover:bg-[#1A2233]"
                title={effectiveToolbarVisible ? 'Hide bottom toolbar' : 'Show bottom toolbar'}
                aria-label={effectiveToolbarVisible ? 'Hide bottom toolbar' : 'Show bottom toolbar'}
              >
                {effectiveToolbarVisible ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
              </button>
            )}
          </div>
        </main>

        {/* ── COLLAPSIBLE RIGHT SIDEBAR (Desktop: smooth width collapse; Mobile: slide-over drawer) ── */}
        <aside
          className={`fixed inset-y-0 right-0 z-30 flex flex-col border-l border-zinc-200 bg-white transition-all duration-300 ease-out dark:border-white/10 dark:bg-[#111622] lg:static ${
            sidebarVisible
              ? 'w-80 translate-x-0 opacity-100'
              : 'pointer-events-none w-0 translate-x-full overflow-hidden border-l-0 opacity-0 lg:translate-x-0'
          }`}
        >
          <div className="flex w-80 shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <h3 className="font-heading text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Participants
              </h3>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold dark:bg-white/10">
                {totalParticipants}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setShowInviteModal(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-500/10 dark:text-blue-400"
                title="Invite people"
              >
                <UserPlus size={13} />
                <span>Invite</span>
              </button>
              <button
                onClick={() => setSidebarVisible(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10"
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
                  className={`flex items-center justify-between rounded-xl border px-2.5 py-2 transition-colors ${
                    p.isSpeaking
                      ? 'border-blue-500/50 bg-blue-500/5'
                      : 'border-zinc-200/80 bg-zinc-50/70 dark:border-white/5 dark:bg-white/[0.03]'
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
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        {p.isSpeaking ? 'Speaking' : p.screenSharing ? 'Sharing screen' : 'Connected'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <ConnectionBadge quality={p.connectionQuality} />
                    {p.audioEnabled ? (
                      <Mic size={13} className="text-emerald-500" />
                    ) : (
                      <MicOff size={13} className="text-red-500" />
                    )}
                    {p.videoEnabled ? (
                      <Video size={13} className="text-zinc-600 dark:text-zinc-300" />
                    ) : (
                      <VideoOff size={13} className="text-zinc-400/60" />
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Remote Control Section */}
            <div className="space-y-2.5 border-t border-zinc-200 pt-4 dark:border-white/10">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold">
                  <MonitorCog size={14} className="text-blue-500" />
                  <span>Remote Control</span>
                </h4>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
                  {rcSession ? 'Active' : 'Permission required'}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                Assist a participant only after they approve your request. Control can be stopped anytime.
              </p>
              {rcSession ? (
                <button
                  onClick={endControlSession}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/15 px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/25 dark:text-red-400"
                >
                  <MonitorCog size={14} />
                  <span>Stop Control ({rcSession.mode})</span>
                </button>
              ) : (
                <button
                  onClick={requestControl}
                  disabled={remoteParticipants.length === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
                >
                  <MonitorCog size={14} />
                  <span>Request Remote Control</span>
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Drawers & Modals */}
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
