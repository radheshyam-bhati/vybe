import { WS_BASE } from '../config.js';

/**
 * Signaling WebSocket Service
 * Handles WebRTC signaling (offers, answers, ICE) and custom events (remote control, screen share)
 * Connects to /ws/signaling endpoint
 */

class SignalingService {
  constructor() {
    this.ws = null;
    this.reconnectInterval = 3000;
    this.maxReconnectAttempts = 10;
    this.reconnectAttempts = 0;
    this.intentionallyClosed = false;
    this.messageQueue = [];
    this.listeners = new Map();
    this.connectTimer = null;
  }

  connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.intentionallyClosed = false;

    // Clear any pending connect timer
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
    }

    // Defer connection to avoid React StrictMode double-mount issues
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      this._doConnect();
    }, 0);
  }

  _doConnect() {
    try {
      const url = `${WS_BASE}/ws/signaling`;
      this.ws = new WebSocket(url);
    } catch (e) {
      this._emit('error', e);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.flushQueue();
      this._emit('open');
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this._emit('message', data);
        this._emit(data.type, data);
      } catch {
        this._emit('message', event.data);
      }
    };

    this.ws.onclose = (event) => {
      this._emit('close', event);
      if (!this.intentionallyClosed) this.scheduleReconnect();
    };

    this.ws.onerror = (event) => this._emit('error', event);
  }

  disconnect() {
    this.intentionallyClosed = true;
    this.reconnectAttempts = this.maxReconnectAttempts;
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.ws) {
      this.ws.close(1000, 'User disconnected');
      this.ws = null;
    }
  }

  send(data) {
    const message = typeof data === 'string' ? data : JSON.stringify(data);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(message);
      return true;
    }
    this.messageQueue.push(message);
    return false;
  }

  isConnected() {
    return !!(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  flushQueue() {
    while (this.messageQueue.length > 0 && this.isConnected()) {
      this.ws.send(this.messageQueue.shift());
    }
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) return;
    this.reconnectAttempts++;
    const delay = this.reconnectInterval * Math.min(this.reconnectAttempts, 5);
    setTimeout(() => {
      if (!this.intentionallyClosed) this._doConnect();
    }, delay);
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  off(event, handler) {
    this.listeners.get(event)?.delete(handler);
  }

  _emit(event, data) {
    this.listeners.get(event)?.forEach((h) => {
      try {
        h(data);
      } catch (e) {
        console.warn('[Signaling] listener error:', e);
      }
    });
  }

  // Convenience methods for call signaling
  sendOffer(targetUserId, sdp, withVideo) {
    this.send({ type: 'offer', targetUserId, sdp, withVideo });
  }

  sendAnswer(targetUserId, sdp) {
    this.send({ type: 'answer', targetUserId, sdp });
  }

  sendIceCandidate(targetUserId, candidate) {
    this.send({ type: 'ice-candidate', targetUserId, candidate });
  }

  sendCallEnd(targetUserId) {
    this.send({ type: 'callEnd', targetUserId });
  }

  sendScreenShare(targetUserId, sharing) {
    this.send({ type: 'screen.share', targetUserId, sharing });
  }

  // Remote control methods
  sendRemoteControlRequest(targetUserId, mode, permissions, sessionId) {
    this.send({ type: 'remote-control.request', targetUserId, mode, permissions, sessionId });
  }

  sendRemoteControlAccept(targetUserId, sessionId) {
    this.send({ type: 'remote-control.accept', targetUserId, sessionId });
  }

  sendRemoteControlDeny(targetUserId, sessionId, reason) {
    this.send({ type: 'remote-control.deny', targetUserId, sessionId, reason });
  }

  sendRemoteControlStop(targetUserId, sessionId) {
    this.send({ type: 'remote-control.stop', targetUserId, sessionId });
  }
}

// Singleton instance
export const signalingService = new SignalingService();
export default signalingService;