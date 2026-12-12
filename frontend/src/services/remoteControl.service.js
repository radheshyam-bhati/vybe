/**
 * Enhanced Remote Control Service
 * FaceTime-style remote control with granular permissions, multi-party queue, and reliability
 */

// Permission modes (more granular than FaceTime/Zoom)
export const RemoteControlMode = {
  FULL: 'full',              // Full mouse + keyboard + clipboard + file transfer
  MOUSE_ONLY: 'mouse-only',  // Point, click, scroll only
  VIEW_ONLY: 'view-only',    // Watch only, no interaction
  ANNOTATE: 'annotate',      // Draw/highlight on screen
  PRESENTER: 'presenter',    // Keyboard + clipboard (for presenting)
};

// Default permissions for each mode
export const MODE_PERMISSIONS = {
  [RemoteControlMode.FULL]: {
    mouse: true,
    keyboard: true,
    clipboard: false,
    fileTransfer: false,
    scroll: true,
    rightClick: true,
    dragDrop: true,
  },
  [RemoteControlMode.MOUSE_ONLY]: {
    mouse: true,
    keyboard: false,
    clipboard: false,
    fileTransfer: false,
    scroll: true,
    rightClick: true,
    dragDrop: true,
  },
  [RemoteControlMode.VIEW_ONLY]: {
    mouse: false,
    keyboard: false,
    clipboard: false,
    fileTransfer: false,
    scroll: false,
    rightClick: false,
    dragDrop: false,
  },
  [RemoteControlMode.ANNOTATE]: {
    mouse: true,
    keyboard: false,
    clipboard: false,
    fileTransfer: false,
    scroll: true,
    rightClick: false,
    dragDrop: false,
  },
  [RemoteControlMode.PRESENTER]: {
    mouse: false,
    keyboard: true,
    clipboard: false,
    fileTransfer: false,
    scroll: false,
    rightClick: false,
    dragDrop: false,
  },
};

// Mode display info
export const MODE_INFO = {
  [RemoteControlMode.FULL]: {
    label: 'Full Control',
    description: 'Mouse, keyboard, clipboard, files',
    icon: '🎮',
    color: 'text-green-400',
  },
  [RemoteControlMode.MOUSE_ONLY]: {
    label: 'Mouse Only',
    description: 'Point, click, scroll — no typing',
    icon: '🖱️',
    color: 'text-blue-400',
  },
  [RemoteControlMode.VIEW_ONLY]: {
    label: 'View Only',
    description: 'Watch only, no interaction',
    icon: '👁️',
    color: 'text-gray-400',
  },
  [RemoteControlMode.ANNOTATE]: {
    label: 'Annotate',
    description: 'Draw and highlight on screen',
    icon: '✏️',
    color: 'text-yellow-400',
  },
  [RemoteControlMode.PRESENTER]: {
    label: 'Presenter Mode',
    description: 'Type and paste, no mouse control',
    icon: '🎤',
    color: 'text-purple-400',
  },
};

/**
 * Remote Control Manager
 * Handles request/accept/deny, data channel, input injection, and session management
 */
export class RemoteControlManager {
  constructor(room, signaling) {
    this.room = room;
    this.signaling = signaling;
    this.dataChannel = null;
    if (typeof window !== 'undefined' && window.vybeDesktop?.stopHostAgent) {
      window.vybeDesktop.stopHostAgent().catch(() => {});
    }
    this._unsubDesktopKill?.();
    this._unsubDesktopKill = null;

    this.session = null;
    this.isController = false;
    this.isTarget = false;
    this.inputQueue = [];
    this.ackTimer = new Map();
    this.sequence = 0;
    this.pendingRequests = new Map(); // For multi-party queue
    this.listeners = new Set();
  }

  // Event emitter methods
  on(event, callback) {
    this.listeners.add({ event, callback });
    return () => this.listeners.delete({ event, callback });
  }

  emit(event, data) {
    this.listeners.forEach(({ event: e, callback }) => {
      if (e === event || e === '*') {
        try { callback(data); } catch (err) { console.warn('[RC] Listener error:', err); }
      }
    });
  }

  /**
   * Request remote control of another user's screen
   * @param {string} targetUserId - User ID to control
   * @param {string} mode - Permission mode (defaults to MOUSE_ONLY for FaceTime-style)
   */
  async requestControl(targetUserId, mode = RemoteControlMode.MOUSE_ONLY) {
    if (this.session) {
      throw new Error('Already in a remote control session');
    }

    const permissions = MODE_PERMISSIONS[mode] || MODE_PERMISSIONS[RemoteControlMode.FULL];
    const sessionId = crypto.randomUUID();

    this.session = {
      id: sessionId,
      targetUserId,
      mode,
      permissions,
      status: 'pending',
      createdAt: Date.now(),
    };

    // Optional WebRTC data channel if supported by the underlying participant
    if (typeof this.room?.localParticipant?.createDataChannel === 'function') {
      this.dataChannel = this.room.localParticipant.createDataChannel(`rc-${targetUserId}`, {
        ordered: true,
        maxRetransmits: 3,
        priority: 'high',
      });
      this.setupDataChannel();
    }

    // Send request via signaling
    this.signaling.send({
      type: 'remote-control.request',
      targetUserId,
      mode,
      permissions,
      sessionId,
    });

    // Wait for response (with timeout)
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.cleanup();
        reject(new Error('Remote control request timed out'));
      }, 30000);

      const handler = (event) => {
        if (event.type === 'remote-control.accept' && event.sessionId === this.session?.id) {
          clearTimeout(timeout);
          this.signaling.off('remote-control.response', handler);
          this.session.status = 'active';
          this.isController = true;
          resolve(this.session);
        } else if (event.type === 'remote-control.deny' && event.sessionId === this.session?.id) {
          clearTimeout(timeout);
          this.signaling.off('remote-control.response', handler);
          this.cleanup();
          reject(new Error(event.reason || 'Request denied'));
        } else if (event.type === 'remote-control.queued') {
          // Multi-party queue support
          this.emit('queued', { position: event.position });
        }
      };

      this.signaling.on('remote-control.response', handler);
    });
  }

  /**
   * Accept a remote control request (target side)
   * @param {Object} request - The request data from signaling
   */
  async acceptControl(request) {
    if (this.session?.status === 'active') {
      throw new Error('Already in an active session');
    }

    const { sessionId, controllerId, mode, permissions } = request;

    this.session = {
      id: sessionId,
      controllerId,
      mode,
      permissions,
      status: 'active',
      createdAt: Date.now(),
    };

    this.isTarget = true;

    // Set up data channel for receiving input if supported
    if (typeof this.room?.localParticipant?.createDataChannel === 'function') {
      this.dataChannel = this.room.localParticipant.createDataChannel(`rc-${sessionId}`, {
        ordered: true,
        maxRetransmits: 3,
        priority: 'high',
      });
      this.setupDataChannel();
    }

    // Notify controller
    this.signaling.send({
      type: 'remote-control.accept',
      targetUserId: controllerId,
      sessionId,
    });

    // Start OS-level host agent when running in Vybe Desktop
    if (typeof window !== 'undefined' && window.vybeDesktop?.startHostAgent) {
      this._desktopSeq = 0;
      window.vybeDesktop.startHostAgent({
        sessionId,
        shareId: request.shareId || sessionId,
        sessionKeyB64: request.sessionKeyB64 || '',
      }).catch(() => {});
      window.vybeDesktop.checkAccessibilityPermission?.(true).catch(() => {});
      this._unsubDesktopKill = window.vybeDesktop.onKillSwitch?.(() => {
        this.stopControl();
      });
    }

    this.emit('session-started', { session: this.session, isTarget: true });
  }

  /**
   * Deny a remote control request
   * @param {string} sessionId
   * @param {string} controllerId
   * @param {string} reason
   */
  denyControl(sessionId, controllerId, reason = 'Denied by user') {
    this.signaling.send({
      type: 'remote-control.deny',
      targetUserId: controllerId,
      sessionId,
      reason,
    });
    this.cleanup();
  }

  /**
   * Stop/revoke active remote control session
   */
  stopControl() {
    if (!this.session) return;

    if (this.isController) {
      this.signaling.send({
        type: 'remote-control.stop',
        targetUserId: this.session.targetUserId,
        sessionId: this.session.id,
      });
    } else if (this.isTarget) {
      this.signaling.send({
        type: 'remote-control.stop',
        targetUserId: this.session.controllerId,
        sessionId: this.session.id,
      });
    }

    this.emit('session-ended', { session: this.session });
    this.cleanup();
  }

  /**
   * Set up data channel event handlers
   */
  setupDataChannel() {
    if (!this.dataChannel) return;

    this.dataChannel.onopen = () => {
      console.log('[RC] Data channel opened');
      this.flushQueue();
    };

    this.dataChannel.onclose = () => {
      console.log('[RC] Data channel closed');
      if (this.session?.status === 'active') {
        this.emit('connection-lost');
      }
    };

    this.dataChannel.onerror = (err) => {
      console.error('[RC] Data channel error:', err);
    };

    this.dataChannel.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        this.handleDataChannelMessage(data);
      } catch (err) {
        console.warn('[RC] Failed to parse message:', err);
      }
    };
  }

  /**
   * Handle incoming data channel messages
   */
  handleDataChannelMessage(data) {
    switch (data.type) {
      case 'input':
        this.handleInputEvent(data.payload);
        // Send ACK
        this.send({ type: 'ack', sequence: data.sequence });
        break;
      case 'ack':
        this.handleAck(data.sequence);
        break;
      case 'ping':
        this.send({ type: 'pong', sequence: data.sequence });
        break;
    }
  }

  /**
   * Handle input event from controller (target side)
   */
  handleInputEvent(payload) {
    if (!this.session?.permissions) return;

    const perms = this.session.permissions;

    if (typeof window !== 'undefined' && window.vybeDesktop?.validateAndInject && this.isTarget) {
      const desktopEv = this.toDesktopInputEvent(payload, perms);
      if (desktopEv) {
        window.vybeDesktop.validateAndInject(desktopEv).catch(() => {});
        return;
      }
    }

    switch (payload.type) {
      case 'mouse':
        if (perms.mouse) this.injectMouseEvent(payload);
        break;
      case 'keyboard':
        if (perms.keyboard) this.injectKeyboardEvent(payload);
        break;
      case 'scroll':
        if (perms.scroll) window.scrollBy(payload.deltaX, payload.deltaY);
        break;
      case 'clipboard':
        if (perms.clipboard) this.handleClipboard(payload);
        break;
    }
  }

  toDesktopInputEvent(payload, perms) {
    const seq = ++this._desktopSeq || 1;
    this._desktopSeq = seq;
    const base = {
      sessionId: this.session.id,
      shareId: this.session.shareId || this.session.id,
      seq,
      ts: Date.now(),
    };
    if (payload.type === 'mouse' && perms.mouse) {
      const btn = payload.button === 2 ? 'right' : payload.button === 1 ? 'middle' : 'left';
      const nx = typeof payload.normX === 'number' ? payload.normX : (payload.x || 0) / (window.innerWidth || 1);
      const ny = typeof payload.normY === 'number' ? payload.normY : (payload.y || 0) / (window.innerHeight || 1);
      if (payload.typeName === 'mousedown' || payload.event === 'mousedown' || payload.action === 'down') {
        return { ...base, type: 'mouse_down', x: nx, y: ny, button: btn };
      }
      if (payload.typeName === 'mouseup' || payload.event === 'mouseup' || payload.action === 'up') {
        return { ...base, type: 'mouse_up', x: nx, y: ny, button: btn };
      }
      return { ...base, type: 'mouse_move', x: nx, y: ny };
    }
    if (payload.type === 'scroll' && perms.scroll) {
      return { ...base, type: 'wheel', x: 0.5, y: 0.5, deltaX: payload.deltaX || 0, deltaY: payload.deltaY || 0 };
    }
    if (payload.type === 'keyboard' && perms.keyboard) {
      return {
        ...base,
        type: payload.action === 'up' || payload.event === 'keyup' ? 'key_up' : 'key_down',
        code: payload.code || '',
        key: payload.key || '',
        modifiers: {
          ctrl: !!payload.ctrlKey,
          alt: !!payload.altKey,
          meta: !!payload.metaKey,
          shift: !!payload.shiftKey,
        },
      };
    }
    return null;
  }

  /**
   * Inject mouse event into the page
   */
  injectMouseEvent(payload) {
    const { x, y, type, button, buttons } = payload;
    const target = document.elementFromPoint(x, y);
    if (!target) return;

    const event = new MouseEvent(type, {
      clientX: x,
      clientY: y,
      button,
      buttons,
      bubbles: true,
      cancelable: true,
      composed: true, // Cross shadow DOM
      view: window,
    });

    target.dispatchEvent(event);
  }

  /**
   * Inject keyboard event into the page
   */
  injectKeyboardEvent(payload) {
    const { key, code, type, ctrlKey, shiftKey, altKey, metaKey } = payload;
    const target = document.activeElement || document.body;

    const event = new KeyboardEvent(type, {
      key,
      code,
      ctrlKey,
      shiftKey,
      altKey,
      metaKey,
      bubbles: true,
      cancelable: true,
      composed: true,
    });

    target.dispatchEvent(event);
  }

  /**
   * Handle clipboard operations
   */
  async handleClipboard(payload) {
    if (payload.action === 'read') {
      try {
        const text = await navigator.clipboard.readText();
        this.send({ type: 'clipboard', action: 'read', text, sequence: payload.sequence });
      } catch (err) {
        console.warn('[RC] Clipboard read failed:', err);
      }
    } else if (payload.action === 'write') {
      try {
        await navigator.clipboard.writeText(payload.text);
        this.send({ type: 'clipboard', action: 'write', success: true, sequence: payload.sequence });
      } catch (err) {
        console.warn('[RC] Clipboard write failed:', err);
      }
    }
  }

  /**
   * Send input event from controller side
   */
  sendInput(payload) {
    const sequence = ++this.sequence;
    const message = { type: 'input', payload: { ...payload, sequence }, sequence };

    if (this.dataChannel?.readyState === 'open') {
      this.send(message);
      // Track for retransmission
      this.ackTimer.set(sequence, setTimeout(() => this.retransmit(sequence), 100));
    } else {
      this.inputQueue.push(message);
    }
  }

  /**
   * Send message over data channel
   */
  send(message) {
    if (this.dataChannel?.readyState === 'open') {
      this.dataChannel.send(JSON.stringify(message));
    }
  }

  /**
   * Flush queued messages when channel opens
   */
  flushQueue() {
    while (this.inputQueue.length > 0) {
      const msg = this.inputQueue.shift();
      this.send(msg);
      this.ackTimer.set(msg.sequence, setTimeout(() => this.retransmit(msg.sequence), 100));
    }
  }

  /**
   * Handle ACK for sent message
   */
  handleAck(sequence) {
    const timer = this.ackTimer.get(sequence);
    if (timer) {
      clearTimeout(timer);
      this.ackTimer.delete(sequence);
    }
  }

  /**
   * Retransmit unacknowledged message
   */
  retransmit(sequence) {
    const msg = this.inputQueue.find(m => m.sequence === sequence);
    if (msg && this.dataChannel?.readyState === 'open') {
      this.send(msg);
      this.ackTimer.set(sequence, setTimeout(() => this.retransmit(sequence), 200));
    }
  }

  /**
   * Clean up session
   */
  cleanup() {
    // Clear timers
    this.ackTimer.forEach(timer => clearTimeout(timer));
    this.ackTimer.clear();
    this.inputQueue = [];

    // Close data channel
    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }

    if (typeof window !== 'undefined' && window.vybeDesktop?.stopHostAgent) {
      window.vybeDesktop.stopHostAgent().catch(() => {});
    }
    this._unsubDesktopKill?.();
    this._unsubDesktopKill = null;

    this.session = null;
    this.isController = false;
    this.isTarget = false;
  }

  // Convenience methods for controller
  sendMouseEvent(x, y, type, button = 0, buttons = 0) {
    this.sendInput({ type: 'mouse', x, y, eventType: type, button, buttons });
  }

  sendKeyboardEvent(key, code, type, modifiers = {}) {
    this.sendInput({ type: 'keyboard', key, code, eventType: type, ...modifiers });
  }

  sendScrollEvent(deltaX, deltaY) {
    this.sendInput({ type: 'scroll', deltaX, deltaY });
  }

  async requestClipboardRead() {
    const sequence = ++this.sequence;
    return new Promise((resolve) => {
      const handler = (data) => {
        if (data.type === 'clipboard' && data.action === 'read' && data.sequence === sequence) {
          this.off('data', handler);
          resolve(data.text);
        }
      };
      this.on('data', handler);
      this.sendInput({ type: 'clipboard', action: 'read', sequence });
    });
  }

  async requestClipboardWrite(text) {
    const sequence = ++this.sequence;
    return new Promise((resolve) => {
      const handler = (data) => {
        if (data.type === 'clipboard' && data.action === 'write' && data.sequence === sequence) {
          this.off('data', handler);
          resolve(data.success);
        }
      };
      this.on('data', handler);
      this.sendInput({ type: 'clipboard', action: 'write', text, sequence });
    });
  }
}

/**
 * Create a remote control manager instance
 */
export function createRemoteControlManager(room, signaling) {
  return new RemoteControlManager(room, signaling);
}