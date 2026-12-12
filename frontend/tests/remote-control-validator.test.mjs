import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HostEventValidator,
  signControlEvent,
  SUSTAINED_ABUSE_DROPS,
} from '../src/services/remoteControlValidator.js';

const KEY_B64 = Buffer.from('0123456789abcdef0123456789abcdef').toString('base64url');

function makeValidator(now = Date.now()) {
  return new HostEventValidator({
    sessionId: 'sess-1',
    shareId: 'share-1',
    sessionKeyB64: KEY_B64,
    expiryMs: now + 60_000,
  });
}

test('accepts valid signed mouse_move and rejects replay, bad MAC, wrong shareId, stale ts, unknown fields, and dangerous combos', async () => {
  const now = 1_700_000_000_000;
  const v = makeValidator(now);

  const valid = {
    type: 'mouse_move',
    sessionId: 'sess-1',
    shareId: 'share-1',
    seq: 1,
    ts: now,
    x: 0.5,
    y: 0.25,
  };
  valid.mac = await signControlEvent(valid, KEY_B64);

  const ok = await v.validate(valid, now);
  assert.equal(ok.ok, true);

  // Replay same seq -> rejected
  const replay = await v.validate(valid, now + 10);
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'replay_or_out_of_order');

  // Forged MAC -> rejected
  const forged = { ...valid, seq: 2, mac: 'forged-mac' };
  const badMac = await v.validate(forged, now + 10);
  assert.equal(badMac.ok, false);
  assert.equal(badMac.reason, 'bad_mac');

  // Wrong shareId -> rejected
  const wrongShare = { ...valid, seq: 2, shareId: 'share-other' };
  wrongShare.mac = await signControlEvent(wrongShare, KEY_B64);
  assert.equal((await v.validate(wrongShare, now + 10)).reason, 'wrong_share');

  // Stale timestamp (>2s) -> rejected
  const stale = { ...valid, seq: 2, ts: now - 5000 };
  stale.mac = await signControlEvent(stale, KEY_B64);
  assert.equal((await v.validate(stale, now)).reason, 'stale_timestamp');

  // Unknown field -> rejected
  const extra = { ...valid, seq: 2, evil: true };
  assert.equal((await v.validate(extra, now)).reason, 'unknown_field:evil');

  // Out of bounds coords -> rejected
  const oob = { ...valid, seq: 2, x: 1.5 };
  oob.mac = await signControlEvent(oob, KEY_B64);
  assert.equal((await v.validate(oob, now)).reason, 'coords_out_of_bounds');

  // Dangerous OS shortcut (Ctrl+Alt+Delete and Cmd+Opt+Escape) -> blocked
  const ctrlAltDel = {
    type: 'key_down',
    sessionId: 'sess-1',
    shareId: 'share-1',
    seq: 2,
    ts: now,
    code: 'Delete',
    key: 'Delete',
    modifiers: { ctrl: true, alt: true },
  };
  ctrlAltDel.mac = await signControlEvent(ctrlAltDel, KEY_B64);
  assert.equal((await v.validate(ctrlAltDel, now)).reason, 'blocked_dangerous_combo');
});

test('rate limits mouse flood and terminates after sustained abuse', async () => {
  const now = Date.now();
  const v = makeValidator(now);

  // Consume all 60 mouse tokens
  for (let i = 1; i <= 60; i++) {
    const ev = { type: 'mouse_move', sessionId: 'sess-1', shareId: 'share-1', seq: i, ts: now, x: 0.1, y: 0.1 };
    ev.mac = await signControlEvent(ev, KEY_B64);
    const res = await v.validate(ev, now);
    assert.equal(res.ok, true);
  }

  // Flood past limit until sustained abuse closes validator
  let terminated = false;
  for (let i = 61; i <= 61 + SUSTAINED_ABUSE_DROPS + 2; i++) {
    const ev = { type: 'mouse_move', sessionId: 'sess-1', shareId: 'share-1', seq: i, ts: now, x: 0.1, y: 0.1 };
    ev.mac = await signControlEvent(ev, KEY_B64);
    const res = await v.validate(ev, now);
    assert.equal(res.ok, false);
    if (res.terminate) {
      terminated = true;
      break;
    }
  }
  assert.equal(terminated, true);
});

test('rejects events after capability token expiry', async () => {
  const now = 1_700_000_000_000;
  const v = new HostEventValidator({
    sessionId: 'sess-1',
    shareId: 'share-1',
    sessionKeyB64: KEY_B64,
    expiryMs: now + 1000,
  });
  const ev = { type: 'mouse_move', sessionId: 'sess-1', shareId: 'share-1', seq: 1, ts: now + 1500, x: 0.2, y: 0.2 };
  ev.mac = await signControlEvent(ev, KEY_B64);
  const res = await v.validate(ev, now + 1500);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'capability_expired');
});
