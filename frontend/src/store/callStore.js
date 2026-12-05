import { create } from 'zustand';

/**
 * Call state container for the Vybe real-time media layer.
 * The media transport itself is internal (VybeRTC layer); this store only
 * tracks user-facing call state.
 */
export const useCallStore = create((set) => ({
  activeCall: null, // { callId, type: 'audio'|'video'|'meeting', direction, peerId, peerName, startedAt }
  incoming: null, // { callId, conversationId, fromUserId, fromName, withVideo, callType, type }
  connected: false,
  participantCount: 0,
  screenShare: false,
  muted: false,
  videoOff: false,
  ringing: false,
  showScreenShareControls: false,
  // Remote control state
  remoteControlSession: null, // { id, mode, permissions, status, isTarget, isController, controllerName, targetName }
  incomingRemoteControlRequest: null, // { fromUserId, fromName, mode, permissions, sessionId }

  startCall: (call) =>
    set({ activeCall: { ...call, startedAt: Date.now() }, incoming: null, ringing: false }),

  setIncoming: (incoming) => set({ incoming, ringing: !!incoming }),
  clearIncoming: () => set({ incoming: null, ringing: false }),

  setConnected: (connected) => set({ connected }),
  setParticipantCount: (count) => set({ participantCount: count }),
  setScreenShare: (on) => set({ screenShare: on }),
  setMuted: (muted) => set({ muted }),
  setVideoOff: (videoOff) => set({ videoOff }),
  setShowScreenShareControls: (show) => set({ showScreenShareControls: show }),

  // Remote control actions
  setRemoteControlSession: (session) => set({ remoteControlSession: session }),
  clearRemoteControlSession: () => set({ remoteControlSession: null }),
  setIncomingRemoteControlRequest: (request) => set({ incomingRemoteControlRequest: request }),

  endCall: () =>
    set({
      activeCall: null,
      incoming: null,
      connected: false,
      participantCount: 0,
      screenShare: false,
      muted: false,
      videoOff: false,
      ringing: false,
      showScreenShareControls: false,
      remoteControlSession: null,
      incomingRemoteControlRequest: null
    }),
  reset: () =>
    set({
      activeCall: null,
      incoming: null,
      connected: false,
      participantCount: 0,
      screenShare: false,
      muted: false,
      videoOff: false,
      ringing: false,
      showScreenShareControls: false,
      remoteControlSession: null,
      incomingRemoteControlRequest: null
    })
}));
