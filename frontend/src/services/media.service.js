// livekit-client is loaded lazily (dynamic import) so the media engine only
// enters the bundle when a call/meeting is actually started.
import { apiPost } from './api.js';
import { useCallStore } from '../store/callStore.js';
import { useUiStore } from '../store/uiStore.js';
import { signalingService } from './signaling.service.js';

/**
 * Vybe real-time media engine (white-labeled).
 *
 * The underlying media transport is an internal implementation detail. This
 * facade exposes only Vybe concepts (calls, meetings, participants, tracks)
 * and never leaks the transport's identity, branding, or protocol into the UI
 * or network responses the user sees.
 *
 * Media is delivered over the app's own backend: a short-lived access token is
 * minted server-side and used to join a room scoped to the call/meeting.
 */

let lk = null; // lazy livekit-client module
let room = null;
let audioEnabled = true;
let videoEnabled = true;
let screenShareEnabled = false;
let activeKind = null; // 'audio' | 'video' | 'meeting'
let listeners = new Set();
let qualityMonitorInterval = null;
let currentNetworkQuality = null;

// Opus configuration optimized for poor networks
const OPUS_CONFIG = {
  // Bitrate settings (bps)
  bitrate: 24000,           // Target 24 kbps (excellent voice quality)
  maxBitrate: 32000,        // Cap at 32 kbps
  minBitrate: 6000,         // Floor at 6 kbps

  // Resilience features
  complexity: 10,           // Max CPU for best compression (0-10)
  packetLossPct: 15,        // Expect up to 15% packet loss
  useInbandFec: true,       // CRITICAL: In-band FEC for loss recovery
  useDtx: true,             // Discontinuous Transmission (silence suppression)
  maxPlaybackRate: 48000,   // Full-band audio
  channels: 1,              // Mono for calls (saves bandwidth)

  // Advanced
  ptime: 20,                // Packet time (ms)
  maxAverageBitrate: 32000, // Max average bitrate
};

// Video simulcast layers (auto-switched based on bandwidth)
const VIDEO_LAYERS = [
  { rid: 'q', scaleFactor: 0.25, maxBitrate: 150000, maxFps: 15 },   // Low: 180p @ 15fps
  { rid: 'h', scaleFactor: 0.5,  maxBitrate: 500000, maxFps: 24 },   // Medium: 360p @ 24fps
  { rid: 'f', scaleFactor: 1.0,  maxBitrate: 2500000, maxFps: 30 },  // High: 720p @ 30fps
];

async function lkModule() {
  if (!lk) lk = await import('livekit-client');
  return lk;
}

function emit(event, payload) {
  listeners.forEach((fn) => {
    try {
      fn(event, payload);
    } catch (e) {
      console.warn('[Media] listener error:', e);
    }
  });
}

function clearRoomState() {
  room = null;
  audioEnabled = true;
  videoEnabled = true;
  screenShareEnabled = false;
  activeKind = null;
  currentNetworkQuality = null;
  stopQualityMonitoring();
}

/**
 * Request a media access token for a call session from the backend.
 * @param {string} callId
 */
async function fetchCallToken(callId) {
  const res = await apiPost(`/api/calls/${callId}/token`, {});
  const data = res?.data || res;
  if (!data?.token) {
    throw new Error(res?.message || 'Could not start the call');
  }
  return data; // { url, token, room }
}

/**
 * Join the media room for a call session.
 * @param {string} callId
 * @param {{ withVideo?: boolean }} [opts]
 */
export async function joinCall(callId, opts = {}) {
  const { url, token } = await fetchCallToken(callId);
  await joinRoom(url, token, {
    kind: opts.withVideo ? 'video' : 'audio',
    publishAudio: true,
    publishVideo: !!opts.withVideo
  });
}

/**
 * Join a meeting room (used by the meetings feature).
 * @param {string} roomName
 * @param {{ title?: string }} [opts]
 */
export async function joinMeetingRoom(roomName, opts = {}) {
  const res = await apiPost('/api/meetings/room-token', { room: roomName });
  const data = res?.data || res;
  if (!data?.token) {
    throw new Error(res?.message || 'Could not join the meeting');
  }
  const { url, token } = data;
  await joinRoom(url, token, { kind: 'meeting', publishAudio: true, publishVideo: true });
}

async function joinRoom(url, token, { kind, publishAudio, publishVideo }) {
  if (room) {
    throw new Error('Already in a call');
  }

  const { Room, RoomEvent, Track } = await lkModule();
  const r = new Room({
    adaptiveStream: true,
    dynacast: true,
    disconnectOnPageLeave: false,
    // Audio capture defaults with Opus resilience config
    audioCaptureDefaults: {
      red: true,              // Redundant Audio Data (RFC 2198)
      fec: true,              // Forward Error Correction (RFC 5109)
      dtx: true,              // Discontinuous Transmission
      maxBitrate: OPUS_CONFIG.maxBitrate,
      // Opus-specific options (passed via constraints)
      opus: OPUS_CONFIG,
    },
    // Video capture defaults with simulcast
    videoCaptureDefaults: {
      simulcast: true,
      codec: 'vp9',           // VP9 better than VP8 at low bitrates
      maxBitrate: VIDEO_LAYERS[2].maxBitrate,
      maxFps: VIDEO_LAYERS[2].maxFps,
    },
    // Screen share defaults
    screenShareCaptureDefaults: {
      simulcast: true,
      codec: 'vp9',
      maxBitrate: 3000000,
      maxFps: 15,             // Lower fps for screen share clarity on poor networks
    },
  });

  // Track events
  r.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
    const el = track.attach();
    emit('track-subscribed', { track, publication: pub, participant, element: el });
  });
  r.on(RoomEvent.TrackUnsubscribed, (track) => {
    track.detach();
    emit('track-unsubscribed', { track });
  });
  r.on(RoomEvent.ParticipantConnected, (p) => emit('participant-connected', p));
  r.on(RoomEvent.ParticipantDisconnected, (p) => emit('participant-disconnected', p));
  r.on(RoomEvent.ParticipantCountChanged, () => emit('count-changed', r.participants.size));
  r.on(RoomEvent.Disconnected, () => {
    emit('disconnected', {});
    clearRoomState();
  });

  // Connection quality events (LiveKit provides this)
  r.on(RoomEvent.ConnectionQualityChanged, (quality) => {
    const mapped = mapConnectionQuality(quality);
    currentNetworkQuality = mapped;
    emit('connection-quality', mapped);
  });

  await r.connect(url, token);
  activeKind = kind;

  // Connect signaling WebSocket for custom events (remote control, etc.)
  signalingService.connect();

  if (publishAudio) {
    await r.localParticipant.setMicrophoneEnabled(true).catch((e) => {
      console.warn('[Media] mic publish failed:', e);
      useUiStore.getState().toast('Microphone unavailable — you can still join silently', 'error');
    });
  }
  if (publishVideo) {
    await r.localParticipant.setCameraEnabled(true).catch((e) => {
      console.warn('[Media] camera publish failed:', e);
      useUiStore.getState().toast('Camera unavailable — starting audio-only', 'error');
    });
  }

  room = r;

  // Configure Opus encoder on published audio track
  if (publishAudio) {
    await configureOpusEncoder(r);
  }

  // Start quality monitoring
  startQualityMonitoring(r);

  emit('joined', { kind });
}

/**
 * Configure Opus encoder with resilience settings
 */
async function configureOpusEncoder(roomInstance) {
  try {
    const audioPub = roomInstance.localParticipant.getTrackPublication('microphone');
    if (audioPub?.track) {
      // LiveKit doesn't expose Opus config directly after publish
      // These are set via audioCaptureDefaults above
      console.log('[Media] Opus config applied via capture defaults');
    }
  } catch (e) {
    console.warn('[Media] Could not configure Opus encoder:', e);
  }
}

/**
 * Start periodic quality monitoring using getStats
 */
function startQualityMonitoring(roomInstance) {
  stopQualityMonitoring();
  qualityMonitorInterval = setInterval(async () => {
    if (!roomInstance || roomInstance.state !== 'connected') return;
    try {
      const stats = await getConnectionStats(roomInstance);
      const quality = analyzeStats(stats);
      currentNetworkQuality = quality;
      emit('connection-quality', quality);
    } catch (e) {
      console.warn('[Media] Quality monitoring error:', e);
    }
  }, 2000); // Every 2 seconds
}

function stopQualityMonitoring() {
  if (qualityMonitorInterval) {
    clearInterval(qualityMonitorInterval);
    qualityMonitorInterval = null;
  }
}

/**
 * Get WebRTC connection statistics
 */
async function getConnectionStats(roomInstance) {
  const { RTCStatsReport } = await lkModule();
  // LiveKit's Room has getStats() method
  return await roomInstance.getStats();
}

/**
 * Analyze stats and compute network quality
 */
function analyzeStats(stats) {
  let rtt = 0, jitter = 0, packetLoss = 0, availableBitrate = 0;
  let audioStats = null, videoStats = null;

  stats.forEach((report) => {
    if (report.type === 'candidate-pair' && report.nominated) {
      rtt = report.currentRoundTripTime * 1000; // Convert to ms
      availableBitrate = report.availableOutgoingBitrate || 0;
    }
    if (report.type === 'inbound-rtp' && report.kind === 'audio') {
      jitter = report.jitter * 1000; // Convert to ms
      packetLoss = report.packetsLost / (report.packetsReceived + report.packetsLost) || 0;
      audioStats = report;
    }
    if (report.type === 'outbound-rtp' && report.kind === 'video') {
      videoStats = report;
    }
  });

  // Calculate MOS (Mean Opinion Score) estimate
  const mos = calculateMOS(rtt, jitter, packetLoss);

  // Determine quality level
  let level = 'excellent';
  let actions = [];
  if (mos >= 4.0) level = 'excellent';
  else if (mos >= 3.5) { level = 'good'; actions.push('Quality is good'); }
  else if (mos >= 3.0) { level = 'fair'; actions.push('Consider reducing video quality'); }
  else if (mos >= 2.5) { level = 'poor'; actions.push('Switching to lower video layer'); actions.push('Audio may have artifacts'); }
  else { level = 'critical'; actions.push('Audio quality severely degraded'); actions.push('Recommend audio-only mode'); }

  // Auto-adapt video layer based on available bandwidth
  const targetLayer = calculateTargetLayer(availableBitrate);
  if (room && videoStats) {
    adaptVideoLayer(targetLayer);
  }

  return {
    mos: Number(mos.toFixed(1)),
    rtt: Math.round(rtt),
    jitter: Math.round(jitter),
    packetLoss: Number((packetLoss * 100).toFixed(1)),
    availableBitrate: Math.round(availableBitrate / 1000), // kbps
    level,
    actions,
    targetLayer,
    timestamp: Date.now(),
  };
}

/**
 * Calculate MOS estimate from network metrics
 * Based on ITU-T G.107 E-model simplified
 */
function calculateMOS(rtt, jitter, packetLoss) {
  // Base MOS for Opus at 24kbps
  let mos = 4.3;

  // RTT penalty (ms)
  if (rtt > 100) mos -= (rtt - 100) * 0.001;
  if (rtt > 300) mos -= (rtt - 300) * 0.002;

  // Jitter penalty (ms)
  if (jitter > 30) mos -= (jitter - 30) * 0.01;
  if (jitter > 100) mos -= (jitter - 100) * 0.02;

  // Packet loss penalty (%)
  mos -= packetLoss * 100 * 0.1;

  return Math.max(1.0, Math.min(5.0, mos));
}

/**
 * Calculate target simulcast layer based on available bandwidth
 */
function calculateTargetLayer(availableBitrateBps) {
  const kbps = availableBitrateBps / 1000;
  if (kbps < 300) return 0;      // Low
  if (kbps < 800) return 1;      // Medium
  return 2;                       // High
}

/**
 * Adapt video simulcast layer
 */
async function adaptVideoLayer(targetLayer) {
  if (!room) return;
  try {
    const videoPub = room.localParticipant.getTrackPublication('camera');
    if (videoPub?.track?.setSimulcastLayer) {
      await videoPub.track.setSimulcastLayer(targetLayer);
      console.log(`[Media] Switched to simulcast layer ${targetLayer}`);
    }
  } catch (e) {
    console.warn('[Media] Failed to adapt video layer:', e);
  }
}

/**
 * Map LiveKit connection quality to our format
 */
function mapConnectionQuality(lkQuality) {
  const levels = ['excellent', 'good', 'fair', 'poor', 'critical'];
  return {
    mos: 5 - lkQuality * 0.8,
    rtt: 0,
    jitter: 0,
    packetLoss: 0,
    availableBitrate: 0,
    level: levels[lkQuality] || 'unknown',
    actions: [],
    targetLayer: 2 - lkQuality,
    timestamp: Date.now(),
  };
}

export async function leaveCall() {
  if (room) {
    await room.disconnect().catch(() => {});
    room = null;
  }
  // Disconnect signaling WebSocket
  signalingService.disconnect();
  clearRoomState();
  emit('left', {});
}

export function isInCall() {
  return !!room;
}

export function getRoom() {
  return room;
}

export function getActiveKind() {
  return activeKind;
}

export function getParticipants() {
  if (!room) return [];
  return [...room.remoteParticipants.values()];
}

/**
 * Get current network quality
 */
export function getNetworkQuality() {
  return currentNetworkQuality;
}

export async function toggleMute() {
  if (!room) return false;
  audioEnabled = !audioEnabled;
  await room.localParticipant.setMicrophoneEnabled(audioEnabled).catch(() => {});
  useCallStore.getState().setMuted(!audioEnabled);
  return !audioEnabled;
}

export async function toggleVideo() {
  if (!room) return false;
  videoEnabled = !videoEnabled;
  await room.localParticipant.setCameraEnabled(videoEnabled).catch(() => {});
  useCallStore.getState().setVideoOff(!videoEnabled);
  return !videoEnabled;
}

export async function toggleScreenShare() {
  if (!room) return false;
  if (screenShareEnabled) {
    await room.localParticipant.setScreenShareEnabled(false).catch(() => {});
    screenShareEnabled = false;
  } else {
    await room.localParticipant.setScreenShareEnabled(true, {
      codec: 'vp9',
      simulcast: true,
      maxBitrate: 3000000,
      maxFps: 15,
    }).catch((e) => {
      console.warn('[Media] screen share failed:', e);
      useUiStore.getState().toast('Screen sharing is not available', 'error');
    });
    screenShareEnabled = true;
  }
  useCallStore.getState().setScreenShare(screenShareEnabled);
  return screenShareEnabled;
}

/**
 * Subscribe to media engine events.
 * @returns {() => void} unsubscribe
 */
export function onMediaEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const mediaService = {
  joinCall,
  joinMeetingRoom,
  leaveCall,
  isInCall,
  getRoom,
  getActiveKind,
  getParticipants,
  toggleMute,
  toggleVideo,
  toggleScreenShare,
  getNetworkQuality,
  onMediaEvent,
  getSignaling: () => signalingService
};

export default mediaService;