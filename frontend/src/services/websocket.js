import { WS_BASE } from '../config.js';

/**
 * WebSocket client with automatic reconnection and server-heartbeat support.
 * Port of the legacy websocket-client.js, adapted for the React app.
 */
class WebSocketClient {
  constructor(url, options = {}) {
    this.url = url;
    this.reconnectInterval = options.reconnectInterval ?? 3000;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 10;
    this.onOpen = options.onOpen || (() => {});
    this.onClose = options.onClose || (() => {});
    this.onMessage = options.onMessage || (() => {});
    this.onError = options.onError || (() => {});

    this.ws = null;
    this.reconnectAttempts = 0;
    this.intentionallyClosed = false;
    this.messageQueue = [];
  }

  connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.intentionallyClosed = false;

    try {
      this.ws = new WebSocket(this.url);
    } catch (e) {
      this.onError(e);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.flushQueue();
      this.onOpen();
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ping') {
          this.send({ type: 'pong', timestamp: Date.now() });
          return;
        }
        this.onMessage(data);
      } catch {
        this.onMessage(event.data);
      }
    };

    this.ws.onclose = (event) => {
      this.onClose(event);
      if (!this.intentionallyClosed) this.scheduleReconnect();
    };

    this.ws.onerror = (event) => this.onError(event);
  }

  disconnect() {
    this.intentionallyClosed = true;
    this.reconnectAttempts = this.maxReconnectAttempts;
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
    return this.ws && this.ws.readyState === WebSocket.OPEN;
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
      if (!this.intentionallyClosed) this.connect();
    }, delay);
  }
}

class WebSocketService {
  constructor() {
    this.client = null;
    this.connected = false;
    this._listeners = new Map();
    this._connectTimer = null;
  }

  connect(path = '/ws/chat') {
    if (this.client && this.client.isConnected()) return;
    // Defer the actual socket creation by one tick. Under React StrictMode the
    // effect mount/cleanup/mount sequence would otherwise open a socket and
    // immediately abort it mid-handshake (noisy console errors). The cleanup's
    // disconnect() cancels this timer before any socket is created.
    this._connectTimer = setTimeout(() => {
      this._connectTimer = null;
      this.client = new WebSocketClient(`${WS_BASE}${path}`, {
        onOpen: () => {
          this.connected = true;
          this._emit('open');
        },
        onClose: () => {
          this.connected = false;
          this._emit('close');
        },
        onMessage: (data) => this._emit('message', data),
        onError: () => {
          this.connected = false;
          this._emit('error');
        }
      });
      this.client.connect();
    }, 0);
  }

  disconnect() {
    if (this._connectTimer) {
      clearTimeout(this._connectTimer);
      this._connectTimer = null;
    }
    if (this.client) {
      this.client.disconnect();
      this.client = null;
    }
    this.connected = false;
  }

  send(data) {
    return this.client ? this.client.send(data) : false;
  }

  isConnected() {
    return !!(this.client && this.client.isConnected());
  }

  on(event, handler) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(handler);
    return () => this._listeners.get(event)?.delete(handler);
  }

  _emit(event, data) {
    this._listeners.get(event)?.forEach((h) => {
      try {
        h(data);
      } catch (e) {
        console.warn('[WS] listener error:', e);
      }
    });
  }

  sendTyping(receiverId, conversationId, isTyping) {
    const payload = { type: 'typing', isTyping };
    if (conversationId) payload.conversationId = conversationId;
    else if (receiverId) payload.receiverId = receiverId;
    this.send(payload);
  }

  sendMessage(data) {
    return this.send({ type: 'message.send', ...data });
  }
}

export const wsService = new WebSocketService();
export default wsService;
