// livekit-client is loaded lazily (dynamic import) so the media engine only
// enters the bundle when a call/meeting is actually started.
import { apiPost } from './api.js';
import { useCallStore } from '../store/callStore.js';
import { useUiStore } from '../store/uiStore.js';
import { useAuthStore } from '../store/authStore.js';
import { signalingService } from './signaling.service.js';
import { p2pMediaEngine } from './p2pMedia.service.js';
import {
  LAYER_LIMITS,
  getNetworkProfileHint,
  calculateTargetLayer,
  computeAdaptiveAudioBitrate,
} from './networkAdaptation.js';

export { getNetworkProfileHint, calculateTargetLayer };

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
let lastAdaptedTier = null;
let activeSpeakerSids = new Set();
const attachedAudioElements = new Map(); // trackSid -> HTMLAudioElement
const selectedDevices = { audioinput: '', videoinput: '', audiooutput: '' };

const CONNECT_TIMEOUT_MS = 20_000;

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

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
  lastAdaptedTier = null;
  lastAudioBitrate = null;
  lastRemoteQuality = null;
  activeSpeakerSids = new Set();
  attachedAudioElements.forEach((el) => {
    try { el.remove(); } catch {}
  });
  attachedAudioElements.clear();
  stopQualityMonitoring();
}

function getPublicationBySource(participant, source) {
  if (!participant) return null;
  if (typeof participant.getTrackPublication === 'function') {
    const direct = participant.getTrackPublication(source);
    if (direct) return direct;
  }
  const pubs = participant.trackPublications ? [...participant.trackPublications.values()] : [];
  return pubs.find((p) => p?.source === source) || null;
}

function buildParticipantSnapshot(p) {
  const micPub = getPublicationBySource(p, 'microphone');
  const camPub = getPublicationBySource(p, 'camera');
  const ssPub = getPublicationBySource(p, 'screen_share');
  return {
    sid: p.sid,
    identity: p.identity,
    name: p.name || p.identity,
    isLocal: !!p.isLocal,
    isSpeaking: activeSpeakerSids.has(p.sid) || !!p.isSpeaking,
    audioEnabled: micPub ? !micPub.isMuted : false,
    videoEnabled: camPub ? !camPub.isMuted && !!(camPub.track || camPub.isSubscribed) : false,
    screenSharing: ssPub ? !ssPub.isMuted && !!(ssPub.track || ssPub.isSubscribed) : false,
    connectionQuality: p.connectionQuality ?? null,
  };
}

function emitParticipantsSnapshot(r) {
  if (!r) return;
  const list = [
    buildParticipantSnapshot(r.localParticipant),
    ...[...r.remoteParticipants.values()].map(buildParticipantSnapshot),
  ];
  emit('participants-changed', {
    participants: list,
    remoteCount: r.remoteParticipants.size,
  });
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
 * @param {{ withVideo?: boolean, publishAudio?: boolean, publishVideo?: boolean, selectedDevices?: { audioinput?: string, videoinput?: string, audiooutput?: string } }} [opts]
 */
function shouldFallbackToP2P(err) {
  if (!err) return false;
  if ([503, 429, 402].includes(err.status)) return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('not configured') ||
    msg.includes('quota') ||
    msg.includes('limit') ||
    msg.includes('capacity') ||
    msg.includes('timed out') ||
    msg.includes('unavailable') ||
    msg.includes('failed to connect') ||
    msg.includes('could not establish')
  );
}

async function joinP2PFallback({ roomId, kind, publishAudio, publishVideo, selectedDevices: deviceOverrides }) {
  const me = useAuthStore.getState().user;
  activeKind = kind;
  await p2pMediaEngine.join({
    roomId,
    userId: me?.id,
    userName: me?.displayName || me?.username || 'You',
    kind,
    publishAudio,
    publishVideo,
    selectedDevices: deviceOverrides || selectedDevices,
    emit,
  });
  useUiStore.getState().toast('Connected via direct P2P WebRTC mode', 'info');
}

export async function joinCall(callId, opts = {}) {
  const kind = opts.withVideo ? 'video' : 'audio';
  try {
    const { url, token } = await fetchCallToken(callId);
    await joinRoom(url, token, {
      kind,
      publishAudio: opts.publishAudio ?? false,  // Default OFF like meetings
      publishVideo: opts.publishVideo ?? false,  // Default OFF like meetings
      selectedDevices: opts.selectedDevices,
    });
  } catch (err) {
    if (!shouldFallbackToP2P(err)) throw err;
    console.warn('[Media] LiveKit unavailable, switching to P2P WebRTC fallback:', err?.message);
    await joinP2PFallback({
      roomId: `call-${callId}`,
      kind,
      publishAudio: opts.publishAudio ?? false,
      publishVideo: opts.publishVideo ?? false,
      selectedDevices: opts.selectedDevices,
    });
  }
}

/**
 * Join a meeting room (used by the meetings feature).
 * @param {string} roomName
 * @param {{ title?: string }} [opts]
 */
export async function joinMeetingRoom(roomName, opts = {}) {
  try {
    const res = await apiPost('/api/meetings/room-token', {
      room: roomName,
      joinToken: opts.joinToken
    });
    const data = res?.data || res;
    if (!data?.token) {
      throw new Error(res?.message || 'Could not join the meeting');
    }
    const { url, token } = data;
    // Mic & camera default to OFF unless the user explicitly enabled them pre-join
    await joinRoom(url, token, {
      kind: 'meeting',
      publishAudio: !!opts.publishAudio,
      publishVideo: !!opts.publishVideo,
      skipSignaling: false
    });
    return data;
  } catch (err) {
    if (!shouldFallbackToP2P(err)) throw err;
    console.warn('[Media] LiveKit unavailable for meeting, switching to P2P WebRTC fallback:', err?.message);
    await joinP2PFallback({
      roomId: roomName,
      kind: 'meeting',
      publishAudio: !!opts.publishAudio,
      publishVideo: !!opts.publishVideo,
    });
    return { room: roomName, fallback: 'p2p' };
  }
}

/**
 * Join a meeting as an unauthenticated guest (no account/login required).
 */
export async function joinMeetingAsGuest(joinToken, displayName, email = '', opts = {}) {
  const res = await apiPost('/api/meetings/guest-join', {
    joinToken,
    displayName,
    email: email || undefined
  });
  const data = res?.data || res;
  if (!data?.token) {
    throw new Error(res?.message || 'Could not join the meeting as guest');
  }
  await joinRoom(data.url, data.token, {
    kind: 'meeting',
    publishAudio: !!opts.publishAudio,
    publishVideo: !!opts.publishVideo,
    skipSignaling: true
  });
  return data;
}

async function joinRoom(url, token, { kind, publishAudio, publishVideo, selectedDevices: deviceOverrides, skipSignaling = false }) {
  if (room) {
    throw new Error('Already in a call');
  }

  const activeDevices = deviceOverrides || selectedDevices;
  const netHint = getNetworkProfileHint();
  const { Room, RoomEvent, AudioPresets, VideoPresets } = await lkModule();

  // Voice-optimized Opus capture (low latency, noise/echo/voice isolation)
  const audioConstraints = activeDevices?.audioinput
    ? { deviceId: { exact: activeDevices.audioinput }, autoGainControl: true, echoCancellation: true, noiseSuppression: true, voiceIsolation: true, channelCount: 1, sampleRate: 48_000 }
    : { autoGainControl: true, echoCancellation: true, noiseSuppression: true, voiceIsolation: true, channelCount: 1, sampleRate: 48_000 };

  const capturePreset =
    netHint.tier === '2g'
      ? VideoPresets.h360
      : netHint.tier === '3g'
        ? VideoPresets.h720
        : VideoPresets.h2160;

  const videoConstraints = activeDevices?.videoinput
    ? { deviceId: { exact: activeDevices.videoinput }, resolution: capturePreset.resolution, frameRate: netHint.maxFps }
    : { resolution: capturePreset.resolution, frameRate: netHint.maxFps };

  const simulcastLayers =
    netHint.tier === '2g'
      ? [VideoPresets.h180, VideoPresets.h360]
      : netHint.tier === '3g'
        ? [VideoPresets.h180, VideoPresets.h360, VideoPresets.h720]
        : [VideoPresets.h180, VideoPresets.h360, VideoPresets.h720, VideoPresets.h1080, VideoPresets.h1440];

  const r = new Room({
    adaptiveStream: true,
    dynacast: true,
    disconnectOnPageLeave: false,
    audioCaptureDefaults: audioConstraints,
    videoCaptureDefaults: videoConstraints,
    publishDefaults: {
      audioPreset: AudioPresets.speech,
      dtx: true,
      red: true,
      simulcast: true,
      videoCodec: 'vp8',
      backupCodec: true,
      videoEncoding: capturePreset.encoding,
      videoSimulcastLayers: simulcastLayers,
      screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 },
      degradationPreference: 'maintain-framerate',
    },
  });

  // Track & participant events
  r.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
    const source = track.source || pub?.source || track.kind;
    if (track.kind === 'audio') {
      const audioEl = track.attach();
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);
      attachedAudioElements.set(track.sid, audioEl);
      if (selectedDevices?.audiooutput && typeof audioEl.setSinkId === 'function') {
        audioEl.setSinkId(selectedDevices.audiooutput).catch(() => {});
      }
      emitParticipantsSnapshot(r);
      return;
    }
    const el = track.attach();
    emit('track-subscribed', { track, publication: pub, participant, element: el, source, kind: track.kind });
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
    const source = track.source || pub?.source || track.kind;
    track.detach();
    const audioEl = attachedAudioElements.get(track.sid);
    if (audioEl) {
      try { audioEl.remove(); } catch {}
      attachedAudioElements.delete(track.sid);
    }
    emit('track-unsubscribed', { track, publication: pub, participant, source, kind: track.kind });
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.TrackMuted, (pub, participant) => {
    emit('track-muted', { publication: pub, participant });
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.TrackUnmuted, (pub, participant) => {
    if (participant && !participant.isLocal && pub?.track && pub.track.kind === 'video') {
      const source = pub.track.source || pub.source || 'camera';
      emit('track-subscribed', {
        track: pub.track,
        publication: pub,
        participant,
        element: pub.track.attach(),
        source,
        kind: pub.track.kind,
      });
    }
    emit('track-unmuted', { publication: pub, participant });
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.TrackPublished, () => emitParticipantsSnapshot(r));
  r.on(RoomEvent.TrackUnpublished, () => emitParticipantsSnapshot(r));
  r.on(RoomEvent.LocalTrackPublished, (pub) => {
    const source = pub?.source || pub?.track?.source;
    if (source === 'camera' && pub.track) {
      emit('local-track-published', { publication: pub, source, element: pub.track.attach() });
    } else if (source === 'screen_share' && pub.track) {
      screenShareEnabled = true;
      useCallStore.getState().setScreenShare(true);
      emit('local-track-published', { publication: pub, source, element: pub.track.attach() });
    } else if (source === 'microphone') {
      audioEnabled = !pub.isMuted;
      useCallStore.getState().setMuted(!audioEnabled);
    }
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.LocalTrackUnpublished, (pub) => {
    const source = pub?.source || pub?.track?.source;
    if (pub?.track) pub.track.detach();
    if (source === 'screen_share') {
      screenShareEnabled = false;
      useCallStore.getState().setScreenShare(false);
      emit('local-track-unpublished', { publication: pub, source });
    } else if (source === 'camera') {
      videoEnabled = false;
      useCallStore.getState().setVideoOff(true);
      emit('local-track-unpublished', { publication: pub, source });
    }
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    activeSpeakerSids = new Set((speakers || []).map((s) => s.sid));
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.ParticipantConnected, (p) => {
    emit('participant-connected', p);
    emit('count-changed', r.remoteParticipants.size);
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.ParticipantDisconnected, (p) => {
    emit('participant-disconnected', p);
    emit('count-changed', r.remoteParticipants.size);
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.Reconnecting, () => {
    emit('reconnecting', {});
  });
  r.on(RoomEvent.Reconnected, () => {
    emit('reconnected', {});
    emitParticipantsSnapshot(r);
  });
  r.on(RoomEvent.Disconnected, () => {
    emit('disconnected', {});
    clearRoomState();
  });
  r.on(RoomEvent.DataReceived, (payload) => {
    try {
      const decoded = JSON.parse(new TextDecoder().decode(payload));
      if (decoded?.type === 'meeting-chat' && decoded.message) {
        emit('meeting-chat', decoded.message);
      } else if (decoded?.type === 'meeting-ended') {
        emit('meeting-ended', decoded);
      }
    } catch {
      // ignore non-JSON data packets
    }
  });

  // Connection quality events (filter to local participant)
  r.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
    if (participant && !participant.isLocal) return;
    const mapped = mapConnectionQuality(quality);
    currentNetworkQuality = mapped;
    emit('connection-quality', mapped);
  });

  await withTimeout(
    r.connect(url, token),
    CONNECT_TIMEOUT_MS,
    'Connection to media server timed out. Check your network and try again.'
  );
  activeKind = kind;

  // Set audio output device if selected
  if (activeDevices?.audiooutput && r.localParticipant) {
    try {
      await r.localParticipant.setAudioOutput(activeDevices.audiooutput);
    } catch (e) {
      console.warn('[Media] Failed to set audio output device:', e);
    }
  }

  // Connect signaling WebSocket for authenticated users (guests use meeting-scoped LiveKit DataChannel + REST)
  if (!skipSignaling) {
    signalingService.connect();
  }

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

  // Sync actual published state after initial join
  audioEnabled = r.localParticipant.isMicrophoneEnabled;
  videoEnabled = r.localParticipant.isCameraEnabled;
  useCallStore.getState().setMuted(!audioEnabled);
  useCallStore.getState().setVideoOff(!videoEnabled);
  emitParticipantsSnapshot(r);
  emit('count-changed', r.remoteParticipants.size);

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
 * Get WebRTC connection statistics from LiveKit's publisher/subscriber peer connections.
 */
async function getConnectionStats(roomInstance) {
  const merged = new Map();
  const pcManager = roomInstance?.engine?.pcManager;
  const pcs = [pcManager?.publisher, pcManager?.subscriber].filter(Boolean);
  for (const pc of pcs) {
    if (typeof pc.getStats === 'function') {
      const report = await pc.getStats().catch(() => null);
      if (report) {
        report.forEach((value, key) => merged.set(key, value));
      }
    }
  }
  return merged;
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

  // Auto-adapt video & audio layers based on available bandwidth (2G/3G -> 4K)
  const targetLayer = calculateTargetLayer(availableBitrate);
  if (room && videoStats) {
    adaptVideoLayer(targetLayer);
  }
  if (room && audioStats) {
    adaptAudioBitrate(availableBitrate, packetLoss);
  }
  if (room && level) {
    adaptRemoteVideoQuality(level);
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

let lastAudioBitrate = null;
let lastRemoteQuality = null;

/**
 * Dynamically adapt local camera publisher encoding (and disable starved
 * upper simulcast layers on 2G/3G) to match network bandwidth.
 */
async function adaptVideoLayer(targetLayer) {
  if (!room || targetLayer === lastAdaptedTier) return;
  try {
    const videoPub = room.localParticipant.getTrackPublication('camera');
    const sender = videoPub?.track?.sender;
    if (!sender || typeof sender.getParameters !== 'function') return;

    const params = sender.getParameters();
    if (!params?.encodings?.length) return;

    const limit = LAYER_LIMITS[targetLayer] || LAYER_LIMITS[3];
    const count = params.encodings.length;
    if (count === 1) {
      params.encodings[0].active = true;
      params.encodings[0].maxBitrate = limit.maxBitrate;
      params.encodings[0].maxFramerate = limit.maxFramerate;
      params.encodings[0].scaleResolutionDownBy = limit.scaleResolutionDownBy;
    } else {
      // Enable simulcast layers proportionally so 2G/3G only sends the lowest active layer
      const maxActiveLayers = targetLayer <= 0 ? 1 : targetLayer === 1 ? Math.min(2, count) : count;
      params.encodings.forEach((enc, idx) => {
        enc.active = idx < maxActiveLayers;
      });
      const topActiveIdx = maxActiveLayers - 1;
      params.encodings[topActiveIdx].maxBitrate = limit.maxBitrate;
      params.encodings[topActiveIdx].maxFramerate = limit.maxFramerate;
    }
    await sender.setParameters(params);
    lastAdaptedTier = targetLayer;
  } catch (e) {
    console.warn('[Media] Failed to adapt video layer:', e);
  }
}

/**
 * Keep voice crystal-clear and unbroken on 2G/3G by scaling Opus bitrate
 * (16 kbps on constrained links -> 32 kbps on healthy links) while DTX+RED stay active.
 */
async function adaptAudioBitrate(availableBitrateBps, packetLoss) {
  if (!room) return;
  const targetBitrate = computeAdaptiveAudioBitrate(availableBitrateBps, packetLoss);
  if (targetBitrate === lastAudioBitrate) return;
  try {
    const audioPub = room.localParticipant.getTrackPublication('microphone');
    const sender = audioPub?.track?.sender;
    if (!sender || typeof sender.getParameters !== 'function') return;
    const params = sender.getParameters();
    if (!params?.encodings?.length) return;
    params.encodings[0].maxBitrate = targetBitrate;
    await sender.setParameters(params);
    lastAudioBitrate = targetBitrate;
  } catch {
    // non-fatal
  }
}

/**
 * Downscale incoming remote video quality on poor/critical links so voice
 * stays uninterrupted and low-latency.
 */
async function adaptRemoteVideoQuality(level) {
  if (!room || level === lastRemoteQuality) return;
  lastRemoteQuality = level;
  try {
    const { VideoQuality } = await lkModule();
    const target =
      level === 'critical' || level === 'poor'
        ? VideoQuality.LOW
        : level === 'fair'
          ? VideoQuality.MEDIUM
          : VideoQuality.HIGH;
    room.remoteParticipants.forEach((p) => {
      p.videoTrackPublications.forEach((pub) => {
        if (typeof pub.setVideoQuality === 'function') {
          pub.setVideoQuality(target);
        }
      });
    });
  } catch {
    // non-fatal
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
  if (p2pMediaEngine.active) {
    await p2pMediaEngine.leave();
  }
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
  return !!room || p2pMediaEngine.active;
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
  if (p2pMediaEngine.active) return p2pMediaEngine.enableAudio(!p2pMediaEngine.audioEnabled);
  if (!room) return false;
  const target = !audioEnabled;
  try {
    await room.localParticipant.setMicrophoneEnabled(target);
    audioEnabled = room.localParticipant.isMicrophoneEnabled;
  } catch (e) {
    console.warn('[Media] toggleMute failed:', e);
    useUiStore.getState().toast(e?.message || 'Microphone permission denied or unavailable', 'error');
    audioEnabled = room.localParticipant.isMicrophoneEnabled;
  }
  useCallStore.getState().setMuted(!audioEnabled);
  emitParticipantsSnapshot(room);
  return !audioEnabled;
}

export async function toggleVideo() {
  if (p2pMediaEngine.active) return p2pMediaEngine.enableVideo(!p2pMediaEngine.videoEnabled);
  if (!room) return false;
  const target = !videoEnabled;
  try {
    await room.localParticipant.setCameraEnabled(target);
    videoEnabled = room.localParticipant.isCameraEnabled;
  } catch (e) {
    console.warn('[Media] toggleVideo failed:', e);
    useUiStore.getState().toast(e?.message || 'Camera permission denied or unavailable', 'error');
    videoEnabled = room.localParticipant.isCameraEnabled;
  }
  useCallStore.getState().setVideoOff(!videoEnabled);
  emitParticipantsSnapshot(room);
  return !videoEnabled;
}

export async function toggleScreenShare() {
  if (p2pMediaEngine.active) return p2pMediaEngine.toggleScreenShare();
  if (!room) return false;
  if (screenShareEnabled) {
    await room.localParticipant.setScreenShareEnabled(false).catch(() => {});
    screenShareEnabled = false;
  } else {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      useUiStore
        .getState()
        .toast(
          'Screen sharing is not supported on this browser/device (desktop browser over HTTPS required)',
          'error'
        );
      return false;
    }
    try {
      await room.localParticipant.setScreenShareEnabled(true, {
        audio: true,
      });
      screenShareEnabled = true;
    } catch (e) {
      const msg = String(e?.message || '');
      const userCancelled = e?.name === 'NotAllowedError' || msg.toLowerCase().includes('permission denied') || msg.toLowerCase().includes('cancelled');
      if (!userCancelled) {
        // Retry without screen audio if browser/OS lacks system-audio capture support
        try {
          await room.localParticipant.setScreenShareEnabled(true, { audio: false });
          screenShareEnabled = true;
          useUiStore.getState().toast('Screen shared without system audio (not supported on this source)', 'info');
        } catch (fallbackErr) {
          console.warn('[Media] screen share failed:', fallbackErr);
          useUiStore.getState().toast(fallbackErr?.message || 'Screen sharing is not available', 'error');
          screenShareEnabled = false;
        }
      } else {
        console.warn('[Media] screen share cancelled:', e);
        useUiStore.getState().toast(e?.message || 'Screen sharing was cancelled', 'info');
        screenShareEnabled = false;
      }
    }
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

export function isAudioOutputSelectionSupported() {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
}

export async function getDevicePermissions() {
  const result = { microphone: 'unknown', camera: 'unknown' };
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return result;
  for (const name of ['microphone', 'camera']) {
    try {
      const status = await navigator.permissions.query({ name });
      result[name] = status.state; // 'granted' | 'denied' | 'prompt'
    } catch {
      result[name] = 'unknown';
    }
  }
  return result;
}

export function onDeviceChange(fn) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
    return () => {};
  }
  navigator.mediaDevices.addEventListener('devicechange', fn);
  return () => navigator.mediaDevices.removeEventListener('devicechange', fn);
}

export function getSelectedDevices() {
  return { ...selectedDevices };
}

export function getParticipantSnapshots() {
  if (p2pMediaEngine.active) return p2pMediaEngine.getParticipantSnapshots();
  if (!room) return [];
  return [
    buildParticipantSnapshot(room.localParticipant),
    ...[...room.remoteParticipants.values()].map(buildParticipantSnapshot),
  ];
}

/**
 * Enumerate available media devices (mic, camera, speaker).
 */
export async function listMediaDevices() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { audioinput: [], videoinput: [], audiooutput: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    audioinput: devices.filter((d) => d.kind === 'audioinput'),
    videoinput: devices.filter((d) => d.kind === 'videoinput'),
    audiooutput: devices.filter((d) => d.kind === 'audiooutput')
  };
}

/**
 * Switch the active capture/playback device mid-call.
 * @param {'audioinput'|'videoinput'|'audiooutput'} kind
 * @param {string} deviceId
 */
export async function switchDevice(kind, deviceId) {
  if (!deviceId) return false;
  selectedDevices[kind] = deviceId;
  if (kind === 'audiooutput') {
    if (!isAudioOutputSelectionSupported()) {
      useUiStore.getState().toast('Speaker selection is not supported in this browser', 'info');
      return false;
    }
    for (const audioEl of attachedAudioElements.values()) {
      await audioEl.setSinkId(deviceId).catch(() => {});
    }
  }
  if (!room) return true;
  try {
    await room.switchActiveDevice(kind, deviceId, true);
    return true;
  } catch (e) {
    console.warn('[Media] device switch failed:', e);
    useUiStore.getState().toast('Could not switch device', 'error');
    return false;
  }
}

export function publishMeetingData(payload) {
  if (p2pMediaEngine.active) {
    p2pMediaEngine.publishData(payload);
    return true;
  }
  if (!room?.localParticipant) return false;
  try {
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    room.localParticipant.publishData(encoded, { reliable: true });
    return true;
  } catch {
    return false;
  }
}

export function getSubscribedMediaTracks() {
  if (p2pMediaEngine.active) return p2pMediaEngine.getSubscribedMediaTracks();
  const cameras = [];
  const screenShares = [];
  if (!room) return { cameras, screenShares };

  const localSs = getPublicationBySource(room.localParticipant, 'screen_share');
  if (localSs?.track && !localSs.isMuted) {
    screenShares.push({
      sid: 'local-screen',
      name: 'You',
      element: localSs.track.attach(),
      isLocal: true,
    });
  }

  for (const p of room.remoteParticipants.values()) {
    const sid = p.sid || p.identity;
    const name = p.name || p.identity || 'Participant';
    const camPub = getPublicationBySource(p, 'camera');
    if (camPub?.track && camPub.isSubscribed && !camPub.isMuted) {
      cameras.push({ sid, element: camPub.track.attach() });
    }
    const ssPub = getPublicationBySource(p, 'screen_share');
    if (ssPub?.track && ssPub.isSubscribed && !ssPub.isMuted) {
      screenShares.push({ sid, name, element: ssPub.track.attach(), isLocal: false });
    }
    const micPub = getPublicationBySource(p, 'microphone');
    if (micPub?.track && micPub.isSubscribed && !attachedAudioElements.has(micPub.track.sid)) {
      const audioEl = micPub.track.attach();
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);
      attachedAudioElements.set(micPub.track.sid, audioEl);
      if (selectedDevices?.audiooutput && typeof audioEl.setSinkId === 'function') {
        audioEl.setSinkId(selectedDevices.audiooutput).catch(() => {});
      }
    }
  }
  return { cameras, screenShares };
}

export const mediaService = {
  joinCall,
  joinMeetingRoom,
  joinMeetingAsGuest,
  publishMeetingData,
  getSubscribedMediaTracks,
  leaveCall,
  isInCall,
  getRoom,
  getActiveKind,
  getParticipants,
  getParticipantSnapshots,
  toggleMute,
  toggleVideo,
  toggleScreenShare,
  listMediaDevices,
  switchDevice,
  getDevicePermissions,
  onDeviceChange,
  isAudioOutputSelectionSupported,
  getSelectedDevices,
  getNetworkQuality,
  onMediaEvent,
  getSignaling: () => signalingService
};

export default mediaService;
