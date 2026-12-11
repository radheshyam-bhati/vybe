import { useEffect, useRef, useState, useCallback } from 'react';
import { useCallStore } from '../../store/callStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { mediaService, onMediaEvent } from '../../services/media.service.js';
import { callService } from '../../services/call.service.js';
import { createRemoteControlManager } from '../../services/remoteControl.service.js';
import { sttService } from '../../services/stt.service.js';
import Spinner from '../ui/Spinner.jsx';
import PrejoinScreen from './PrejoinScreen.jsx';
import ScreenShareModal from './ScreenShareModal.jsx';
import RemoteControlIndicator from './RemoteControlIndicator.jsx';
import RemoteControlRequestModal from './RemoteControlRequestModal.jsx';
import DeviceSettingsDrawer from './DeviceSettingsDrawer.jsx';
import InvitePeopleModal from './InvitePeopleModal.jsx';
import MeetingHeader from './MeetingHeader.jsx';
import MeetingToolbar from './MeetingToolbar.jsx';
import MeetingSidebar from './MeetingSidebar.jsx';
import MeetingChatSidebar from './MeetingChatSidebar.jsx';
import VideoGrid from './VideoGrid.jsx';
import ScreenShareView from './ScreenShareView.jsx';
import BudgetChip from './BudgetChip.jsx';
import TranscriptRail from './TranscriptRail.jsx';

const PREF_KEY = (callId) => `vybe.meeting.ui.${callId || 'default'}`;

function loadUiPrefs(callId) {
  try {
    const raw = sessionStorage.getItem(PREF_KEY(callId));
    return raw ? JSON.parse(raw) : null;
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
  const setConnected = useCallStore((s) => s.setConnected);
  const startCall = useCallStore((s) => s.startCall);
  const endCall = useCallStore((s) => s.endCall);

  const localRef = useRef(null);
  const stageRef = useRef(null);
  const autoHideTimerRef = useRef(null);
  const preImmersivePrefsRef = useRef({ sidebarVisible: true, toolbarVisible: true });

  const [cameraElements, setCameraElements] = useState(() => new Map());
  const [screenShares, setScreenShares] = useState([]);
  const [participants, setParticipants] = useState(() => mediaService.getParticipantSnapshots());
  const [elapsed, setElapsed] = useState(0);

  // Pre-join state (for 1:1 calls when media has not yet been joined)
  const [showPrejoin, setShowPrejoin] = useState(
    () => !activeCall?.joined && activeCall?.type !== 'meeting'
  );

  // Independent UI visibility states
  const [sidebarVisible, setSidebarVisible] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return false;
    return loadUiPrefs(activeCall?.callId)?.sidebarVisible ?? true;
  });
  const [chatVisible, setChatVisible] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [toolbarVisible, setToolbarVisible] = useState(
    () => loadUiPrefs(activeCall?.callId)?.toolbarVisible ?? true
  );
  const [autoHideEnabled, setAutoHideEnabled] = useState(
    () => loadUiPrefs(activeCall?.callId)?.autoHideEnabled ?? false
  );
  const [autoHidden, setAutoHidden] = useState(false);

  // Presentation layout state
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

  // STT / Captions
  const [sttActive, setSttActive] = useState(false);
  const [transcripts, setTranscripts] = useState([]);
  const sttUnsubRef = useRef(null);

  // Persist UI preferences per active meeting
  useEffect(() => {
    if (!activeCall?.callId) return;
    try {
      sessionStorage.setItem(
        PREF_KEY(activeCall.callId),
        JSON.stringify({ sidebarVisible, toolbarVisible, autoHideEnabled })
      );
    } catch {
      // ignore storage errors
    }
  }, [activeCall?.callId, sidebarVisible, toolbarVisible, autoHideEnabled]);

  // Hydrate meeting metadata (creatorId, joinUrl) — skip for guests (already provided by guest-join)
  useEffect(() => {
    if (!activeCall || activeCall.type !== 'meeting' || !activeCall.callId || activeCall.isGuest) {
      setMeetingMeta({ creatorId: activeCall?.creatorId || null, joinUrl: activeCall?.joinUrl || null });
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
      .catch(() => { });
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

  // Auto-hide toolbar on inactivity (never while dialogs/menus are open)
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
    autoHideTimerRef.current = setTimeout(() => setAutoHidden(true), 4000);
  }, [autoHideEnabled, toolbarVisible, hasBlockingDialog]);

  useEffect(() => {
    resetAutoHideTimer();
    return () => {
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    };
  }, [resetAutoHideTimer]);

  // Sync connected state and any already-subscribed remote camera/screen tracks on mount
  useEffect(() => {
    const r = mediaService.getRoom();
    if (r && (r.state === 'connected' || mediaService.isInCall())) {
      useCallStore.getState().setConnected(true);
      setParticipants(mediaService.getParticipantSnapshots());
      const { cameras, screenShares: activeShares } = mediaService.getSubscribedMediaTracks();
      if (cameras.length > 0) {
        setCameraElements((prev) => {
          const next = new Map(prev);
          cameras.forEach((c) => next.set(c.sid, c.element));
          return next;
        });
      }
      if (activeShares.length > 0) {
        setScreenShares(activeShares);
      }
    }
  }, [activeCall?.callId]);

  // Subscribe to media engine events
  useEffect(() => {
    const unsub = onMediaEvent((event, payload) => {
      if (event === 'joined' || event === 'reconnected') {
        useCallStore.getState().setConnected(true);
        setParticipants(mediaService.getParticipantSnapshots());
        const { cameras, screenShares: activeShares } = mediaService.getSubscribedMediaTracks();
        if (cameras.length > 0) {
          setCameraElements((prev) => {
            const next = new Map(prev);
            cameras.forEach((c) => next.set(c.sid, c.element));
            return next;
          });
        }
        if (activeShares.length > 0) {
          setScreenShares(activeShares);
        }
        if (event === 'reconnected') {
          toast('Reconnected to call', 'success');
        }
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
          { sid: 'local-screen', name: 'You', element: payload.element, isLocal: true },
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
      if (event === 'disconnected' || event === 'left') {
        useCallStore.getState().endCall();
      }
      if (event === 'meeting-ended') {
        toast('The host ended the meeting', 'info');
        mediaService.leaveCall().catch(() => {});
        useCallStore.getState().endCall();
      }
    });
    return unsub;
  }, [toast]);

  // Restore layout when screen sharing stops
  useEffect(() => {
    if (screenShares.length === 0) {
      setViewModeOverride('auto');
      setPresentationExpanded(false);
    }
  }, [screenShares.length]);

  // Remote control signaling (authenticated users only; guests cannot initiate remote control)
  useEffect(() => {
    if (!connected || activeCall?.isGuest) return;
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
  const localParticipant = participants.find((p) => p.isLocal) || null;
  const remoteParticipants = participants.filter((p) => !p.isLocal);

  // Re-attach local camera preview when switching between grid & filmstrip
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

  // Handle pre-join completion
  const handlePrejoinComplete = useCallback(async (opts) => {
    setShowPrejoin(false);
    try {
      const callType = activeCall.type === 'video' ? 'video' : 'audio';
      await mediaService.joinCall(activeCall.callId, {
        withVideo: callType === 'video',
        publishAudio: opts.publishAudio,
        publishVideo: opts.publishVideo,
        selectedDevices: opts.selectedDevices,
      });
    } catch (err) {
      setShowPrejoin(true);
      toast(err.message || 'Failed to join call', 'error');
    }
  }, [activeCall, toast]);

  // STT / Captions pipeline
  useEffect(() => {
    if (!connected || activeCall?.type !== 'meeting') return;
    
    let cancelled = false;
    
    const initSTT = async () => {
      try {
        // Subscribe to remote transcripts
        sttUnsubRef.current = sttService.onRemoteTranscript((transcript) => {
          setTranscripts(prev => [...prev.slice(-49), transcript]); // Keep last 50
        });
        
        // Initialize local STT (only if mic is on)
        const micPub = mediaService.getRoom()?.localParticipant?.getTrackPublication('microphone');
        if (micPub?.track) {
          await sttService.initSTT({
            onTranscript: (transcript) => {
              setTranscripts(prev => [...prev.slice(-49), transcript]);
            },
          });
          setSttActive(true);
        }
      } catch (e) {
        console.warn('[CallPanel] STT init failed:', e);
        // Non-fatal, continue without captions
      }
    };
    
    initSTT();
    
    return () => {
      cancelled = true;
      sttService.stopSTT();
      if (sttUnsubRef.current) {
        sttUnsubRef.current();
        sttUnsubRef.current = null;
      }
      setSttActive(false);
    };
  }, [connected, activeCall?.type]);

  // Re-initialize STT when mic is toggled
  useEffect(() => {
    if (!connected || activeCall?.type !== 'meeting' || !sttActive) return;
    
    const micPub = mediaService.getRoom()?.localParticipant?.getTrackPublication('microphone');
    if (micPub?.track && !sttService.isSTTActive()) {
      sttService.initSTT({
        onTranscript: (transcript) => {
          setTranscripts(prev => [...prev.slice(-49), transcript]);
        },
      }).catch(console.warn);
    }
  }, [muted, connected, activeCall?.type, sttActive]);

  // Clean teardown only when CallPanel unmounts
  useEffect(() => {
    return () => {
      mediaService.leaveCall().catch(() => { });
      sttService.stopSTT();
      useCallStore.getState().endCall();
    };
  }, []);

  if (!activeCall) return null;

  // Show pre-join screen for 1:1 calls (not meetings, which have their own pre-join)
  if (showPrejoin && activeCall.type !== 'meeting') {
    return (
      <PrejoinScreen
        callType={activeCall.type}
        conversationId={activeCall.conversationId}
        peerName={activeCall.peerName || 'Call'}
        onJoin={handlePrejoinComplete}
        onCancel={() => {
          endCall();
          mediaService.leaveCall().catch(() => {});
        }}
      />
    );
  }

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
        callService.end(activeCall.callId).catch(() => { });
      } else if (isMeeting && activeCall.callId) {
        callService.leaveMeeting(activeCall.callId, activeCall.guestToken).catch(() => { });
      }
      await mediaService.leaveCall();
    } finally {
      useCallStore.getState().endCall();
    }
  };

  const endMeetingForAll = async () => {
    setConfirmEndAll(false);
    try {
      mediaService.publishMeetingData({ type: 'meeting-ended' });
      if (isMeeting && activeCall.callId) {
        await callService.updateMeetingStatus(activeCall.callId, 'ENDED').catch(() => { });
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
    // Restrict remote control to 1:1 calls only (FaceTime-style)
    const totalParticipants = participants.length;
    if (totalParticipants > 2) {
      toast('Remote control is only available in 1:1 calls', 'info');
      return;
    }
    
    const remoteList = Array.from(mediaService.getRoom()?.remoteParticipants?.values() || []);
    const peerId = remoteParticipants[0]?.identity || remoteList[0]?.identity || activeCall.peerId;
    if (!peerId) {
      toast('Wait for the other participant to join before requesting control', 'info');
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

  return (
    <div
      ref={stageRef}
      onMouseMove={resetAutoHideTimer}
      onTouchStart={resetAutoHideTimer}
      className="fixed inset-0 z-40 flex flex-col bg-zinc-50 text-zinc-900 dark:bg-background dark:text-white"
    >
      {!immersiveMode && (
        <MeetingHeader
          title={title}
          kind={kind}
          elapsedLabel={fmt(elapsed)}
          connected={connected}
          isHost={isHost}
          hasScreenShare={!!activeScreenShare}
          isPresenting={isPresenting}
          isFullscreen={isFullscreen}
          sidebarVisible={sidebarVisible}
          totalParticipants={totalParticipants}
          onToggleViewMode={() => setViewModeOverride((m) => (m === 'grid' ? 'auto' : 'grid'))}
          onToggleFullscreen={toggleFullscreen}
          onToggleSidebar={() => setSidebarVisible((v) => !v)}
        />
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-zinc-100 dark:bg-background">
          {!connected && (
            <div className="flex items-center justify-center gap-2 border-b border-zinc-200 bg-white/90 px-4 py-2 text-xs text-zinc-700 dark:border-border dark:bg-card dark:text-[#A3A3A3]">
              <Spinner size={14} />
              <span>Connecting to real-time media room…</span>
            </div>
          )}

          <div className={`relative flex min-h-0 flex-1 flex-col ${immersiveMode ? 'p-1.5' : 'p-2 sm:p-3'}`}>
            {isPresenting ? (
              <ScreenShareView
                screenShare={activeScreenShare}
                localParticipant={localParticipant}
                remoteParticipants={remoteParticipants}
                cameraElements={cameraElements}
                localVideoRef={localRef}
                user={user}
                videoOff={videoOff}
                muted={muted}
                showThumbnails={showThumbnails}
                presentationExpanded={presentationExpanded}
                immersiveMode={immersiveMode}
                onToggleExpanded={() => setPresentationExpanded((v) => !v)}
                onToggleThumbnails={() => setShowThumbnails((v) => !v)}
                onSwitchToGrid={() => setViewModeOverride('grid')}
                onToggleImmersive={toggleImmersiveMode}
              />
            ) : (
              <VideoGrid
                localParticipant={localParticipant}
                remoteParticipants={remoteParticipants}
                cameraElements={cameraElements}
                localVideoRef={localRef}
                user={user}
                connected={connected}
                isMeeting={isMeeting}
                videoOff={videoOff}
                muted={muted}
                onOpenInvite={() => setShowInviteModal(true)}
              />
            )}

            {rcSession && (
              <div className="pointer-events-auto absolute top-4 left-4 z-20">
                <RemoteControlIndicator session={rcSession} onStop={endControlSession} />
              </div>
            )}
          </div>

          {confirmEndAll && (
            <div className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit max-w-[92vw] flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-white/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur-xl dark:bg-[#181818]/95">
              <span className="font-medium">
                End this meeting for all {totalParticipants} participants?
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConfirmEndAll(false)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:border-border dark:hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  onClick={endMeetingForAll}
                  className="rounded-lg bg-destructive px-3 py-1.5 font-semibold text-white hover:opacity-90"
                >
                  End for All
                </button>
              </div>
            </div>
          )}

          <MeetingToolbar
            effectiveVisible={effectiveToolbarVisible}
            immersiveMode={immersiveMode}
            muted={muted}
            videoOff={videoOff}
            screenShare={screenShare}
            sidebarVisible={sidebarVisible}
            chatVisible={chatVisible}
            unreadChatCount={unreadChatCount}
            totalParticipants={totalParticipants}
            isMeeting={isMeeting}
            isHost={isHost}
            showMoreMenu={showMoreMenu}
            autoHideEnabled={autoHideEnabled}
            onToggleMute={() => mediaService.toggleMute()}
            onToggleVideo={() => mediaService.toggleVideo()}
            onToggleScreenShare={() => mediaService.toggleScreenShare()}
            onOpenInvite={() => setShowInviteModal(true)}
            onToggleSidebar={() => {
              setSidebarVisible((v) => {
                if (!v) setChatVisible(false);
                return !v;
              });
            }}
            onToggleChat={() => {
              setChatVisible((v) => {
                if (!v) setSidebarVisible(false);
                return !v;
              });
            }}
            onToggleMoreMenu={() => setShowMoreMenu((v) => !v)}
            onOpenDevices={() => {
              setShowMoreMenu(false);
              setShowDevices(true);
            }}
            onOpenShareOptions={() => {
              setShowMoreMenu(false);
              useCallStore.getState().setShowScreenShareControls(true);
            }}
            onToggleAutoHide={() => {
              setAutoHideEnabled((v) => !v);
              setShowMoreMenu(false);
            }}
            onToggleImmersive={() => {
              setShowMoreMenu(false);
              toggleImmersiveMode();
            }}
            onLeave={leaveCallOnly}
            onConfirmEndAll={() => setConfirmEndAll(true)}
            onToggleToolbarVisible={() => {
              setToolbarVisible((v) => !v);
              setAutoHidden(false);
            }}
          />
        </main>

        <MeetingSidebar
          visible={sidebarVisible}
          totalParticipants={totalParticipants}
          participants={participants}
          remoteCount={remoteParticipants.length}
          isHost={isHost}
          rcSession={rcSession}
          onOpenInvite={() => setShowInviteModal(true)}
          onClose={() => setSidebarVisible(false)}
          onRequestControl={requestControl}
          onEndControl={endControlSession}
        />

        {isMeeting && (
          <MeetingChatSidebar
            visible={chatVisible}
            meetingId={activeCall.callId}
            guestToken={activeCall.guestToken || null}
            onClose={() => setChatVisible(false)}
            onUnreadChange={setUnreadChatCount}
          />
        )}

        {/* Transcript Rail / Live Captions */}
        {isMeeting && (
          <TranscriptRail
            transcripts={transcripts}
            isActive={sttActive || transcripts.length > 0}
            sttActive={sttActive}
            onToggle={() => {}}
            onClear={() => setTranscripts([])}
            onCopy={() => {
              const text = transcripts.map(t => `${t.speakerName || 'Unknown'}: ${t.text}`).join('\n');
              navigator.clipboard.writeText(text);
              toast('Transcript copied to clipboard', 'success');
            }}
          />
        )}
      </div>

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
