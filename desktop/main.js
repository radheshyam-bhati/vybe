const crypto = require('node:crypto');
const {
  app,
  BrowserWindow,
  Notification,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  session,
  shell,
  systemPreferences,
} = require('electron');
const path = require('node:path');
const { injectOsInput, stopInputInjector } = require('./inputInjector');

// Allow incoming call ringtones & WebAudio before user gesture in desktop app
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const APP_URL = process.env.VYBE_DESKTOP_URL || 'https://calling-system.cv';
const ALLOWED_EVENT_TYPES = new Set([
  'mouse_move',
  'mouse_down',
  'mouse_up',
  'wheel',
  'key_down',
  'key_up',
  'text',
]);

let mainWindow = null;
let hostValidatorState = null;
let isQuitting = false;
let pendingAuthCode = null;

function handleDeepLink(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'vybe:' && parsed.hostname === 'auth') {
      const code = parsed.searchParams.get('code');
      if (code) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          if (!mainWindow.isVisible()) mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send('vybe:auth-code', code);
        } else {
          pendingAuthCode = code;
        }
      }
    }
  } catch {
    // ignore malformed deep links
  }
}

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('vybe', process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient('vybe');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const deepUrl = argv.find((a) => typeof a === 'string' && a.startsWith('vybe://'));
    if (deepUrl) handleDeepLink(deepUrl);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

function b64UrlToBuffer(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  return Buffer.from(b64 + pad, 'base64');
}

function isDangerousKeyCombo(key, code, modifiers = {}) {
  const k = String(key || '').toLowerCase();
  const c = String(code || '').toLowerCase();
  const ctrl = !!modifiers.ctrl;
  const alt = !!modifiers.alt;
  const meta = !!modifiers.meta;
  const shift = !!modifiers.shift;
  if (ctrl && alt && (k === 'delete' || c === 'delete')) return true;
  if (meta && alt && (k === 'escape' || c === 'escape')) return true;
  if ((meta && k === 'l') || (meta && ctrl && k === 'q')) return true;
  if (ctrl && shift && (k === 'escape' || c === 'escape')) return true;
  if (meta && k === 'q') return true;
  return false;
}

function canonicalEventPayload(ev) {
  const base = {
    type: ev.type,
    sessionId: ev.sessionId,
    shareId: ev.shareId,
    seq: ev.seq,
    ts: ev.ts,
  };
  if (ev.type === 'mouse_move') {
    base.x = ev.x;
    base.y = ev.y;
  } else if (ev.type === 'mouse_down' || ev.type === 'mouse_up') {
    base.x = ev.x;
    base.y = ev.y;
    base.button = ev.button;
  } else if (ev.type === 'wheel') {
    base.x = ev.x;
    base.y = ev.y;
    base.deltaX = ev.deltaX;
    base.deltaY = ev.deltaY;
  } else if (ev.type === 'key_down' || ev.type === 'key_up') {
    base.code = ev.code;
    base.key = ev.key;
    base.modifiers = ev.modifiers || {};
  } else if (ev.type === 'text') {
    base.text = ev.text;
  }
  return JSON.stringify(base);
}

function validateHostEvent(ev) {
  if (!hostValidatorState || hostValidatorState.closed) {
    return { ok: false, reason: 'no_active_host_agent' };
  }
  const now = Date.now();
  if (hostValidatorState.expiryMs && now >= hostValidatorState.expiryMs) {
    hostValidatorState.closed = true;
    return { ok: false, reason: 'capability_expired' };
  }
  if (!ev || typeof ev !== 'object' || !ALLOWED_EVENT_TYPES.has(ev.type)) {
    return { ok: false, reason: 'disallowed_event' };
  }
  if (ev.sessionId !== hostValidatorState.sessionId || ev.shareId !== hostValidatorState.shareId) {
    return { ok: false, reason: 'session_or_share_mismatch' };
  }
  if (!Number.isInteger(ev.seq) || ev.seq <= hostValidatorState.lastSeq) {
    return { ok: false, reason: 'replay_or_out_of_order' };
  }
  if (!Number.isFinite(ev.ts) || Math.abs(now - ev.ts) > 2000) {
    return { ok: false, reason: 'stale_timestamp' };
  }
  if (ev.type === 'key_down' || ev.type === 'key_up') {
    if (isDangerousKeyCombo(ev.key, ev.code, ev.modifiers)) {
      return { ok: false, reason: 'blocked_dangerous_combo' };
    }
  }
  if (hostValidatorState.sessionKeyB64) {
    const key = b64UrlToBuffer(hostValidatorState.sessionKeyB64);
    const expected = crypto
      .createHmac('sha256', key)
      .update(canonicalEventPayload(ev))
      .digest('base64url');
    if (typeof ev.mac !== 'string' || ev.mac.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(ev.mac), Buffer.from(expected))) {
      return { ok: false, reason: 'bad_mac' };
    }
  }
  hostValidatorState.lastSeq = ev.seq;
  return { ok: true, event: ev };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Vybe',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#050505',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // Keep WebSockets, ringing & notifications alive in background when closing window on macOS
  mainWindow.on('close', (e) => {
    if (process.platform === 'darwin' && !isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  // Grant camera, microphone, notifications & screen capture permissions cleanly
  const allowedPerms = new Set([
    'media',
    'audioCapture',
    'videoCapture',
    'notifications',
    'display-capture',
    'clipboard-read',
    'clipboard-sanitized-write',
  ]);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(allowedPerms.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return allowedPerms.has(permission);
  });

  // Enable getDisplayMedia screen + system audio picker on desktop
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      if (process.platform === 'darwin') {
        const screenStatus = systemPreferences.getMediaAccessStatus('screen');
        if (screenStatus === 'denied' || screenStatus === 'restricted') {
          const choice = await dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Screen Recording Permission Required',
            message: 'Enable Screen Recording for Vybe',
            detail: 'Screen sharing is currently disabled in macOS Privacy & Security. Click "Open Settings" to enable Vybe, then retry.',
            buttons: ['Open Settings', 'Cancel'],
            defaultId: 0,
            cancelId: 1,
          });
          if (choice.response === 0) {
            shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
          }
          callback({});
          return;
        }
      }
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      if (sources.length > 0) {
        callback({ video: sources[0], audio: 'loopback' });
      } else {
        callback({});
      }
    } catch {
      callback({});
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Open Google OAuth or external auth URLs in the user's default browser
    if (url.startsWith('https://accounts.google.com/')) {
      shell.openExternal(`${APP_URL}/login?desktop_auth=1`);
      return { action: 'deny' };
    }
    const isAuthPopup =
      url.startsWith('https://calling-system.cv/') ||
      url.startsWith('http://localhost:') ||
      url.startsWith('http://127.0.0.1:');
    if (isAuthPopup) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 480,
          height: 620,
          fullscreenable: false,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingAuthCode && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('vybe:auth-code', pendingAuthCode);
      pendingAuthCode = null;
    }
  });

  mainWindow.loadURL(APP_URL);
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') {
    await systemPreferences.askForMediaAccess('microphone').catch(() => {});
    await systemPreferences.askForMediaAccess('camera').catch(() => {});
  }
  createWindow();

  // Global OS-level kill switch hotkey (works even if renderer UI is hung)
  globalShortcut.register('CommandOrControl+Shift+Escape', () => {
    stopInputInjector();
    if (hostValidatorState) {
      hostValidatorState.closed = true;
      hostValidatorState = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('rc:kill-switch');
    }
  });

  ipcMain.handle('rc:start-host-agent', (_event, cfg) => {
    if (!cfg?.sessionId) {
      return { ok: false, reason: 'invalid_config' };
    }
    hostValidatorState = {
      sessionId: cfg.sessionId,
      shareId: cfg.shareId || cfg.sessionId,
      sessionKeyB64: cfg.sessionKeyB64 || '',
      expiryMs: cfg.expiryMs || Date.now() + 30 * 60_000,
      lastSeq: 0,
      closed: false,
    };
    return { ok: true };
  });

  ipcMain.handle('rc:stop-host-agent', () => {
    stopInputInjector();
    hostValidatorState = null;
    return { ok: true };
  });

  ipcMain.handle('rc:check-accessibility', async (_event, prompt = false) => {
    if (process.platform === 'darwin') {
      const trusted = systemPreferences.isTrustedAccessibilityClient(Boolean(prompt));
      if (!trusted && prompt) {
        const choice = await dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'Accessibility Permission Required',
          message: 'Enable Accessibility for Remote Control',
          detail: 'To let approved participants control your mouse and keyboard, enable Vybe in Privacy & Security → Accessibility.',
          buttons: ['Open Settings', 'Cancel'],
          defaultId: 0,
          cancelId: 1,
        });
        if (choice.response === 0) {
          shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
        }
      }
      return {
        supported: true,
        trusted,
      };
    }
    return { supported: process.platform === 'win32', trusted: process.platform === 'win32' };
  });

  ipcMain.handle('rc:open-permission-settings', (_event, kind) => {
    if (process.platform !== 'darwin') return false;
    if (kind === 'screen') {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      return true;
    }
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    return true;
  });

  ipcMain.handle('rc:validate-and-inject', (_event, rawEvent) => {
    const res = validateHostEvent(rawEvent);
    if (!res.ok) return res;
    if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
      return { ok: false, reason: 'accessibility_permission_required' };
    }
    const injected = injectOsInput(res.event);
    if (!injected) {
      return { ok: false, reason: 'os_injection_unavailable' };
    }
    return { ok: true, injected: true };
  });

  ipcMain.handle('vybe:open-external-auth', (_event, rawUrl) => {
    if (typeof rawUrl === 'string' && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))) {
      return shell.openExternal(rawUrl);
    }
    return false;
  });

  ipcMain.on('vybe:incoming-call', (_event, info) => {
    if (process.platform === 'darwin' && app.dock) {
      app.dock.bounce('critical');
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
    if (Notification.isSupported()) {
      const n = new Notification({
        title: `Incoming ${info?.callType === 'video' ? 'Video' : 'Voice'} Call`,
        body: `${info?.fromName || 'Someone'} is calling you on Vybe`,
        urgency: 'critical',
      });
      n.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      });
      n.show();
    }
  });

  app.on('activate', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopInputInjector();
  hostValidatorState = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
