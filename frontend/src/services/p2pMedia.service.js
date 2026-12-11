import { apiGet } from './api.js';
import { signalingService } from './signaling.service.js';
import { getNetworkProfileHint } from './networkAdaptation.js';
import { useCallStore } from '../store/callStore.js';
import { useUiStore } from '../store/uiStore.js';

/**
 * Direct Peer-to-Peer / Mesh WebRTC fallback engine over /ws/signaling + STUN/TURN.
 * Activates automatically whenever LiveKit is unconfigured, unreachable, or its
 * quota is exhausted so voice calls, video calls, and meetings never break.
 */
class P2PMediaEngine {
  constructor() {
    this.active = false;
    this.roomId = null;
    this.userId = null;
    this.userName = 'You';
    this.kind = 'video';
    this.iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    this.peers = new Map(); // peerId -> { pc, dc, name, audioEl, videoEl, screenEl, tracks }
    this.localAudioTrack = null;
    this.localVideoTrack = null;
    this.localScreenTrack = null;
    this.localScreenAudioTrack = null;
    this.audioEnabled = false;
    this.videoEnabled = false;
    this.screenShareEnabled = false;
    this.selectedDevices = { audioinput: '', videoinput: '', audiooutput: '' };
    this.emitFn = null;
    this.unsubs = [];
  }

  async fetchIceServers() {
    try {
      const res = await apiGet('/api/turn/config');
      if (Array.isArray(res?.iceServers) && res.iceServers.length > 0) {
        this.iceServers = res.iceServers;
      }
    } catch {
      // keep default Google STUN
    }
  }

  async join({ roomId, userId, userName, kind = 'video', publishAudio = false, publishVideo = false, selectedDevices, emit }) {
    this.cleanup();
    this.active = true;
    this.roomId = roomId;
    this.userId = String(userId || 'local-' + Math.random().toString(36).slice(2, 8));
    this.userName = userName || 'You';
    this.kind = kind;
    this.emitFn = emit;
    if (selectedDevices) this.selectedDevices = { ...this.selectedDevices, ...selectedDevices };

    await this.fetchIceServers();

    if (publishAudio) {
      await this.enableAudio(true).catch(() => {
        useUiStore.getState().toast('Microphone unavailable — you can still join silently', 'error');
      });
    }
    if (publishVideo) {
      await this.enableVideo(true).catch(() => {
        useUiStore.getState().toast('Camera unavailable — starting audio-only', 'error');
      });
    }

    signalingService.connect();
    this.bindSignaling();

    const sendJoin = () => {
      signalingService.send({ type: 'group.join', groupCallId: this.roomId });
    };
    if (signalingService.isConnected()) {
      sendJoin();
    } else {
      const unsubOpen = signalingService.on('open', sendJoin);
      this.unsubs.push(unsubOpen);
    }

    useCallStore.getState().setMuted(!this.audioEnabled);
    useCallStore.getState().setVideoOff(!this.videoEnabled);
    useCallStore.getState().setConnected(true);
    this.emitSnapshots();
    this.emitFn?.('count-changed', this.peers.size);
    this.emitFn?.('joined', { kind: this.kind, fallback: 'p2p' });
  }

  bindSignaling() {
    this.unsubs.push(
      signalingService.on('group.peers', async (msg) => {
        if (msg.groupCallId !== this.roomId) return;
        for (const p of msg.peers || []) {
          if (p.userId && p.userId !== this.userId) {
            await this.ensurePeer(p.userId, p.name || 'Participant');
          }
        }
      }),
      signalingService.on('group.join', async (msg) => {
        if (msg.groupCallId !== this.roomId || !msg.fromUserId || msg.fromUserId === this.userId) return;
        await this.ensurePeer(msg.fromUserId, msg.fromName || 'Participant');
      }),
      signalingService.on('group.leave', (msg) => {
        if (msg.groupCallId !== this.roomId || !msg.fromUserId) return;
        this.removePeer(msg.fromUserId);
      }),
      signalingService.on('peerLeft', (msg) => {
        if (msg.userId) this.removePeer(msg.userId);
      }),
      signalingService.on('group.offer', async (msg) => {
        if (msg.groupCallId !== this.roomId || !msg.fromUserId) return;
        const entry = await this.ensurePeer(msg.fromUserId, msg.fromName || 'Participant', false);
        await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        signalingService.send({
          type: 'group.answer',
          groupCallId: this.roomId,
          targetUserIds: [msg.fromUserId],
          answer,
        });
      }),
      signalingService.on('group.answer', async (msg) => {
        if (msg.groupCallId !== this.roomId || !msg.fromUserId) return;
        const entry = this.peers.get(msg.fromUserId);
        if (entry?.pc && msg.answer) {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.answer)).catch(() => {});
        }
      }),
      signalingService.on('group.ice-candidate', async (msg) => {
        if (msg.groupCallId !== this.roomId || !msg.fromUserId || !msg.candidate) return;
        const entry = this.peers.get(msg.fromUserId);
        if (entry?.pc) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
      })
    );
  }

  async ensurePeer(peerId, name, allowOffer = true) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const entry = { pc, dc: null, name, audioEl: null, videoEl: null, screenEl: null, tracks: new Map() };
    this.peers.set(peerId, entry);

    // Add active local tracks
    [this.localAudioTrack, this.localVideoTrack, this.localScreenTrack, this.localScreenAudioTrack]
      .filter(Boolean)
      .forEach((t) => pc.addTrack(t, new MediaStream([t])));

    const isInitiator = this.userId < peerId;
    if (isInitiator) {
      const dc = pc.createDataChannel('vybe-data');
      this.wireDataChannel(entry, dc);
    } else {
      pc.ondatachannel = (ev) => this.wireDataChannel(entry, ev.channel);
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        signalingService.send({
          type: 'group.ice-candidate',
          groupCallId: this.roomId,
          targetUserIds: [peerId],
          candidate: ev.candidate,
        });
      }
    };

    pc.ontrack = (ev) => {
      const track = ev.track;
      const participant = { sid: peerId, identity: peerId, name: entry.name };
      if (track.kind === 'audio') {
        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.srcObject = new MediaStream([track]);
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
        entry.audioEl = audioEl;
        this.emitSnapshots();
        return;
      }
      const isScreen = entry.tracks.size > 0 && track.label?.toLowerCase().includes('screen');
      const source = isScreen ? 'screen_share' : 'camera';
      const videoEl = document.createElement('video');
      videoEl.autoplay = true;
      videoEl.playsInline = true;
      videoEl.muted = true;
      videoEl.srcObject = new MediaStream([track]);
      if (isScreen) entry.screenEl = videoEl;
      else entry.videoEl = videoEl;
      entry.tracks.set(track.id, { track, element: videoEl, source, participant });
      this.emitFn?.('track-subscribed', { track, publication: { source }, participant, element: videoEl, source, kind: 'video' });
      this.emitSnapshots();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId);
      }
    };

    this.emitSnapshots();
    this.emitFn?.('count-changed', this.peers.size);

    if (allowOffer && isInitiator) {
      await this.negotiate(peerId, entry);
    }
    return entry;
  }

  wireDataChannel(entry, dc) {
    entry.dc = dc;
    dc.onmessage = (ev) => {
      try {
        const decoded = JSON.parse(ev.data);
        if (decoded?.type === 'meeting-chat' && decoded.message) {
          this.emitFn?.('meeting-chat', decoded.message);
        } else if (decoded?.type === 'meeting-ended') {
          this.emitFn?.('meeting-ended', decoded);
        }
      } catch {
        // ignore
      }
    };
  }

  async negotiate(peerId, entry) {
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      signalingService.send({
        type: 'group.offer',
        groupCallId: this.roomId,
        targetUserIds: [peerId],
        offer,
      });
    } catch {
      // ignore negotiation race
    }
  }

  async renegotiateAll() {
    for (const [peerId, entry] of this.peers.entries()) {
      await this.negotiate(peerId, entry);
    }
  }

  removePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.tracks.forEach(({ track, source, participant }) => {
      this.emitFn?.('track-unsubscribed', { track, publication: { source }, participant, source, kind: 'video' });
    });
    if (entry.audioEl) {
      try { entry.audioEl.remove(); } catch {}
    }
    try { entry.pc.close(); } catch {}
    this.peers.delete(peerId);
    this.emitSnapshots();
    this.emitFn?.('count-changed', this.peers.size);
  }

  async enableAudio(on) {
    if (on) {
      if (!this.localAudioTrack) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: this.selectedDevices.audioinput
            ? { deviceId: { exact: this.selectedDevices.audioinput }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
            : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        this.localAudioTrack = stream.getAudioTracks()[0];
        this.peers.forEach((entry) => entry.pc.addTrack(this.localAudioTrack, stream));
        await this.renegotiateAll();
      }
      this.localAudioTrack.enabled = true;
      this.audioEnabled = true;
    } else {
      if (this.localAudioTrack) this.localAudioTrack.enabled = false;
      this.audioEnabled = false;
    }
    useCallStore.getState().setMuted(!this.audioEnabled);
    this.emitSnapshots();
    return !this.audioEnabled;
  }

  async enableVideo(on) {
    if (on) {
      if (!this.localVideoTrack) {
        const hint = getNetworkProfileHint();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(this.selectedDevices.videoinput ? { deviceId: { exact: this.selectedDevices.videoinput } } : {}),
            height: { ideal: hint.maxCaptureHeight },
            frameRate: { ideal: hint.maxFps },
          },
        });
        this.localVideoTrack = stream.getVideoTracks()[0];
        this.peers.forEach((entry) => entry.pc.addTrack(this.localVideoTrack, stream));
        await this.renegotiateAll();
      }
      this.localVideoTrack.enabled = true;
      this.videoEnabled = true;
    } else {
      if (this.localVideoTrack) this.localVideoTrack.enabled = false;
      this.videoEnabled = false;
    }
    useCallStore.getState().setVideoOff(!this.videoEnabled);
    this.emitSnapshots();
    return !this.videoEnabled;
  }

  async toggleScreenShare() {
    if (this.screenShareEnabled) {
      this.localScreenTrack?.stop();
      this.localScreenAudioTrack?.stop();
      this.localScreenTrack = null;
      this.localScreenAudioTrack = null;
      this.screenShareEnabled = false;
    } else {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).catch(() =>
        navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      );
      this.localScreenTrack = stream.getVideoTracks()[0];
      this.localScreenAudioTrack = stream.getAudioTracks()[0] || null;
      this.peers.forEach((entry) => {
        if (this.localScreenTrack) entry.pc.addTrack(this.localScreenTrack, stream);
        if (this.localScreenAudioTrack) entry.pc.addTrack(this.localScreenAudioTrack, stream);
      });
      await this.renegotiateAll();
      this.localScreenTrack.onended = () => {
        this.screenShareEnabled = false;
        useCallStore.getState().setScreenShare(false);
        this.emitSnapshots();
      };
      this.screenShareEnabled = true;
    }
    useCallStore.getState().setScreenShare(this.screenShareEnabled);
    this.emitSnapshots();
    return this.screenShareEnabled;
  }

  publishData(payload) {
    const raw = JSON.stringify(payload);
    this.peers.forEach((entry) => {
      if (entry.dc && entry.dc.readyState === 'open') {
        entry.dc.send(raw);
      }
    });
  }

  getParticipantSnapshots() {
    const list = [
      {
        sid: this.userId || 'local',
        identity: this.userId || 'local',
        name: this.userName,
        isLocal: true,
        isSpeaking: false,
        audioEnabled: this.audioEnabled,
        videoEnabled: this.videoEnabled,
        screenSharing: this.screenShareEnabled,
        connectionQuality: null,
      },
    ];
    this.peers.forEach((entry, peerId) => {
      list.push({
        sid: peerId,
        identity: peerId,
        name: entry.name,
        isLocal: false,
        isSpeaking: false,
        audioEnabled: !!entry.audioEl,
        videoEnabled: !!entry.videoEl,
        screenSharing: !!entry.screenEl,
        connectionQuality: null,
      });
    });
    return list;
  }

  getSubscribedMediaTracks() {
    const cameras = [];
    const screenShares = [];
    if (this.localScreenTrack && this.screenShareEnabled) {
      const el = document.createElement('video');
      el.autoplay = true;
      el.playsInline = true;
      el.muted = true;
      el.srcObject = new MediaStream([this.localScreenTrack]);
      screenShares.push({ sid: 'local-screen', name: 'You', element: el, isLocal: true });
    }
    this.peers.forEach((entry, peerId) => {
      if (entry.videoEl) {
        cameras.push({ sid: peerId, element: entry.videoEl });
      }
      if (entry.screenEl) {
        screenShares.push({ sid: peerId, name: entry.name, element: entry.screenEl, isLocal: false });
      }
    });
    return { cameras, screenShares };
  }

  emitSnapshots() {
    this.emitFn?.('participants-changed', {
      participants: this.getParticipantSnapshots(),
      remoteCount: this.peers.size,
    });
  }

  async leave() {
    if (this.roomId) {
      signalingService.send({ type: 'group.leave', groupCallId: this.roomId });
    }
    this.cleanup();
  }

  cleanup() {
    this.active = false;
    this.unsubs.forEach((u) => {
      try { u?.(); } catch {}
    });
    this.unsubs = [];
    this.peers.forEach((entry) => {
      if (entry.audioEl) {
        try { entry.audioEl.remove(); } catch {}
      }
      try { entry.pc.close(); } catch {}
    });
    this.peers.clear();
    this.localAudioTrack?.stop();
    this.localVideoTrack?.stop();
    this.localScreenTrack?.stop();
    this.localScreenAudioTrack?.stop();
    this.localAudioTrack = null;
    this.localVideoTrack = null;
    this.localScreenTrack = null;
    this.localScreenAudioTrack = null;
    this.audioEnabled = false;
    this.videoEnabled = false;
    this.screenShareEnabled = false;
    this.roomId = null;
  }
}

export const p2pMediaEngine = new P2PMediaEngine();
