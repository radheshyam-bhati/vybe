/**
 * Host-Agent Trust Boundary: Remote Control Event Validator & Signer.
 *
 * Enforces every security invariant independently of the server or controller:
 *  - Strict event allowlist & field schema (rejects unknown fields, >1KB payloads)
 *  - Normalized 0..1 coordinate bounds clamping/validation
 *  - Monotonic sequence numbers (anti-replay)
 *  - Timestamp skew <= 2000ms (anti-stale replay)
 *  - Per-session HMAC-SHA256 verification (anti-forgery)
 *  - Token-bucket rate limiting (mouse_move <= 60/s, keys <= 50/s)
 *  - Dangerous OS shortcut blocklist (Ctrl+Alt+Del, Cmd+Opt+Esc, Win+L, etc.)
 *  - Fail-closed on any validation or state error
 */

export const ALLOWED_EVENT_TYPES = new Set([
  'mouse_move',
  'mouse_down',
  'mouse_up',
  'wheel',
  'key_down',
  'key_up',
  'text',
]);

export const MAX_EVENT_BYTES = 1024;
export const MAX_TIMESTAMP_SKEW_MS = 2000;
export const MOUSE_RATE_LIMIT_PER_SEC = 60;
export const KEY_RATE_LIMIT_PER_SEC = 50;
export const SUSTAINED_ABUSE_DROPS = 30;

const ALLOWED_FIELDS_BY_TYPE = {
  mouse_move: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'x', 'y']),
  mouse_down: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'x', 'y', 'button']),
  mouse_up: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'x', 'y', 'button']),
  wheel: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'x', 'y', 'deltaX', 'deltaY']),
  key_down: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'code', 'key', 'modifiers']),
  key_up: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'code', 'key', 'modifiers']),
  text: new Set(['type', 'sessionId', 'shareId', 'seq', 'ts', 'mac', 'text']),
};

export function isDangerousKeyCombo(key, code, modifiers = {}) {
  const k = String(key || '').toLowerCase();
  const c = String(code || '').toLowerCase();
  const ctrl = !!modifiers.ctrl;
  const alt = !!modifiers.alt;
  const meta = !!modifiers.meta;
  const shift = !!modifiers.shift;

  // Ctrl+Alt+Del (Windows/Linux SAS)
  if (ctrl && alt && (k === 'delete' || c === 'delete')) return true;
  // Cmd+Opt+Esc (macOS Force Quit)
  if (meta && alt && (k === 'escape' || c === 'escape')) return true;
  // Win+L / Cmd+Ctrl+Q (Lock screen)
  if ((meta && k === 'l') || (meta && ctrl && k === 'q')) return true;
  // Ctrl+Shift+Esc (Task Manager / Kill Switch)
  if (ctrl && shift && (k === 'escape' || c === 'escape')) return true;
  // Cmd+Q (Quit host app)
  if (meta && k === 'q') return true;
  return false;
}

export function canonicalEventPayload(ev) {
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

function b64UrlToBytes(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signControlEvent(ev, sessionKeyB64) {
  const keyBytes = b64UrlToBytes(sessionKeyB64);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const data = new TextEncoder().encode(canonicalEventPayload(ev));
  const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, data);
  return bytesToB64Url(new Uint8Array(sig));
}

export class HostEventValidator {
  constructor({ sessionId, shareId, sessionKeyB64, expiryMs, maxSkewMs = MAX_TIMESTAMP_SKEW_MS }) {
    this.sessionId = sessionId;
    this.shareId = shareId;
    this.sessionKeyB64 = sessionKeyB64;
    this.expiryMs = expiryMs;
    this.maxSkewMs = maxSkewMs;
    this.lastSeq = 0;
    this.mouseBucket = { tokens: MOUSE_RATE_LIMIT_PER_SEC, lastRefill: Date.now() };
    this.keyBucket = { tokens: KEY_RATE_LIMIT_PER_SEC, lastRefill: Date.now() };
    this.dropCount = 0;
    this.closed = false;
  }

  close() {
    this.closed = true;
  }

  consumeToken(bucket, maxPerSec, now) {
    const elapsedSec = Math.max(0, (now - bucket.lastRefill) / 1000);
    bucket.tokens = Math.min(maxPerSec, bucket.tokens + elapsedSec * maxPerSec);
    bucket.lastRefill = now;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  async validate(rawOrObj, now = Date.now()) {
    if (this.closed) return { ok: false, reason: 'session_closed' };
    if (this.expiryMs && now >= this.expiryMs) {
      this.closed = true;
      return { ok: false, reason: 'capability_expired' };
    }

    let ev = rawOrObj;
    if (typeof rawOrObj === 'string') {
      if (new TextEncoder().encode(rawOrObj).length > MAX_EVENT_BYTES) {
        return { ok: false, reason: 'payload_too_large' };
      }
      try {
        ev = JSON.parse(rawOrObj);
      } catch {
        return { ok: false, reason: 'invalid_json' };
      }
    } else if (ev && typeof ev === 'object') {
      if (new TextEncoder().encode(JSON.stringify(ev)).length > MAX_EVENT_BYTES) {
        return { ok: false, reason: 'payload_too_large' };
      }
    } else {
      return { ok: false, reason: 'invalid_payload' };
    }

    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      return { ok: false, reason: 'invalid_payload' };
    }
    if (!ALLOWED_EVENT_TYPES.has(ev.type)) {
      return { ok: false, reason: 'disallowed_event_type' };
    }

    // Reject unknown fields
    const allowedFields = ALLOWED_FIELDS_BY_TYPE[ev.type];
    for (const k of Object.keys(ev)) {
      if (!allowedFields.has(k)) {
        return { ok: false, reason: `unknown_field:${k}` };
      }
    }

    if (ev.sessionId !== this.sessionId) return { ok: false, reason: 'wrong_session' };
    if (ev.shareId !== this.shareId) return { ok: false, reason: 'wrong_share' };

    if (!Number.isInteger(ev.seq) || ev.seq <= this.lastSeq) {
      return { ok: false, reason: 'replay_or_out_of_order' };
    }
    if (!Number.isFinite(ev.ts) || Math.abs(now - ev.ts) > this.maxSkewMs) {
      return { ok: false, reason: 'stale_timestamp' };
    }
    if (typeof ev.mac !== 'string' || !ev.mac) {
      return { ok: false, reason: 'missing_mac' };
    }

    // Schema & numeric bounds check
    if (ev.type === 'mouse_move' || ev.type === 'mouse_down' || ev.type === 'mouse_up' || ev.type === 'wheel') {
      if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y) || ev.x < 0 || ev.x > 1 || ev.y < 0 || ev.y > 1) {
        return { ok: false, reason: 'coords_out_of_bounds' };
      }
    }
    if (ev.type === 'mouse_down' || ev.type === 'mouse_up') {
      if (!['left', 'middle', 'right'].includes(ev.button)) {
        return { ok: false, reason: 'invalid_mouse_button' };
      }
    }
    if (ev.type === 'wheel') {
      if (!Number.isFinite(ev.deltaX) || !Number.isFinite(ev.deltaY) || Math.abs(ev.deltaX) > 2000 || Math.abs(ev.deltaY) > 2000) {
        return { ok: false, reason: 'wheel_out_of_range' };
      }
    }
    if (ev.type === 'key_down' || ev.type === 'key_up') {
      if (typeof ev.code !== 'string' || ev.code.length > 32 || typeof ev.key !== 'string' || ev.key.length > 32) {
        return { ok: false, reason: 'invalid_key_fields' };
      }
      if (isDangerousKeyCombo(ev.key, ev.code, ev.modifiers)) {
        return { ok: false, reason: 'blocked_dangerous_combo' };
      }
    }
    if (ev.type === 'text') {
      if (typeof ev.text !== 'string' || ev.text.length === 0 || ev.text.length > 128) {
        return { ok: false, reason: 'invalid_text_length' };
      }
    }

    // Verify HMAC-SHA256
    const expectedMac = await signControlEvent(ev, this.sessionKeyB64);
    if (!constantTimeEqual(ev.mac, expectedMac)) {
      return { ok: false, reason: 'bad_mac' };
    }

    // Rate limit
    const isMouse = ev.type === 'mouse_move';
    const allowed = isMouse
      ? this.consumeToken(this.mouseBucket, MOUSE_RATE_LIMIT_PER_SEC, now)
      : this.consumeToken(this.keyBucket, KEY_RATE_LIMIT_PER_SEC, now);
    if (!allowed) {
      this.dropCount += 1;
      if (this.dropCount >= SUSTAINED_ABUSE_DROPS) {
        this.closed = true;
        return { ok: false, reason: 'rate_limit_abuse', terminate: true };
      }
      return { ok: false, reason: 'rate_limited' };
    }

    this.lastSeq = ev.seq;
    return { ok: true, event: ev };
  }
}
