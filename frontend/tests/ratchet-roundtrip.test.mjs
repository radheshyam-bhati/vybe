import test from 'node:test';
import assert from 'node:assert/strict';

// The E2EE modules are browser-oriented: config.js touches window/sessionStorage
// at import time. Stub the minimal surface before importing them.
globalThis.window = globalThis.window || {
  API_BASE: '',
  WS_BASE: 'ws://localhost',
  location: { protocol: 'http:', host: 'localhost' },
  fetch: (...args) => fetch(...args)
};
globalThis.sessionStorage = globalThis.sessionStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
};

const {
  generateECDHKeyPair,
  generateECDSAKeyPair,
  exportECDHPublicKey,
  exportECDHPrivateKey,
  importECDHPublicKey,
  importECDHPrivateKey
} = await import('../src/ee2e/crypto.js');

const {
  generateSignedPreKey,
  generateOneTimePreKeys,
  x3dhInitiate,
  x3dhReceive,
  createSession,
  ratchetEncrypt,
  ratchetDecrypt
} = await import('../src/ee2e/ratchet.js');

/**
 * Replicates the e2ee.js session bootstrap for a 1:1 conversation:
 * Alice fetches Bob's pre-key bundle, runs X3DH as initiator; Bob runs the
 * receive side against Alice's ephemeral key. Returns both SessionStates.
 */
async function establishSessions({ useOpk = true } = {}) {
  // Bob (recipient): identity + signed pre-key + optional one-time pre-key.
  const bobIk = await generateECDHKeyPair();
  const bobSigning = await generateECDSAKeyPair();
  const bobSpk = await generateSignedPreKey(bobSigning.privateKey, 1);
  const bobOpks = useOpk ? await generateOneTimePreKeys(1, 0) : [];
  const bobOpk = bobOpks[0] || null;

  // Alice (initiator): identity + ephemeral.
  const aliceIk = await generateECDHKeyPair();
  const aliceEk = await generateECDHKeyPair();

  const ikBPub = await importECDHPublicKey(await exportECDHPublicKey(bobIk.publicKey));
  const spkBPub = await importECDHPublicKey(bobSpk.publicKey);
  const opkBPub = bobOpk ? await importECDHPublicKey(bobOpk.publicKey) : null;

  const rootKeyAlice = await x3dhInitiate(
    aliceIk.privateKey,
    aliceEk.privateKey,
    ikBPub,
    spkBPub,
    opkBPub
  );

  const aliceSession = createSession(rootKeyAlice, aliceEk, spkBPub);
  aliceSession.ratchetFlag = true;
  aliceSession._initialRatchet = true;
  if (bobOpk) aliceSession._usedOpkKeyId = bobOpk.keyId;

  const ikAPub = await importECDHPublicKey(await exportECDHPublicKey(aliceIk.publicKey));
  const ekAPub = await importECDHPublicKey(await exportECDHPublicKey(aliceEk.publicKey));
  const ikBPriv = await importECDHPrivateKey(await exportECDHPrivateKey(bobIk.privateKey));
  const spkBPriv = await importECDHPrivateKey(bobSpk.privateKey);

  const getOpkPrivate = async (keyId) => {
    const opk = bobOpks.find((k) => k.keyId === keyId);
    return opk ? importECDHPrivateKey(opk.privateKey) : null;
  };

  const rootKeyBob = await x3dhReceive(
    ikBPriv,
    spkBPriv,
    ikAPub,
    ekAPub,
    bobOpk ? bobOpk.keyId : null,
    getOpkPrivate
  );

  // Bob's DH ratchet pair must be the signed pre-key pair — the initiator
  // derived chains against the SPK public key.
  const spkPubKey = await importECDHPublicKey(bobSpk.publicKey);
  const bobSession = createSession(rootKeyBob, { publicKey: spkPubKey, privateKey: spkBPriv }, ekAPub);

  return { aliceSession, bobSession };
}

test('x3dh + double ratchet roundtrip (with one-time pre-key)', async () => {
  const { aliceSession, bobSession } = await establishSessions({ useOpk: true });

  const msg1 = await ratchetEncrypt(aliceSession, 'hello bob');
  assert.ok(msg1?.ciphertext, 'encrypt should produce ciphertext');

  const plain1 = await ratchetDecrypt(
    bobSession, msg1.ciphertext, msg1.iv, msg1.messageNum, msg1.ratchetKey || null
  );
  assert.equal(plain1, 'hello bob');
});

test('x3dh + double ratchet roundtrip (without one-time pre-key)', async () => {
  const { aliceSession, bobSession } = await establishSessions({ useOpk: false });

  const msg = await ratchetEncrypt(aliceSession, 'no opk session');
  const plain = await ratchetDecrypt(
    bobSession, msg.ciphertext, msg.iv, msg.messageNum, msg.ratchetKey || null
  );
  assert.equal(plain, 'no opk session');
});

test('ratchet produces unique message keys per message', async () => {
  const { aliceSession, bobSession } = await establishSessions({ useOpk: true });

  const m1 = await ratchetEncrypt(aliceSession, 'first');
  const m2 = await ratchetEncrypt(aliceSession, 'second');
  assert.notEqual(m1.ciphertext, m2.ciphertext);
  assert.notEqual(m1.iv, m2.iv);

  const p1 = await ratchetDecrypt(bobSession, m1.ciphertext, m1.iv, m1.messageNum, m1.ratchetKey || null);
  const p2 = await ratchetDecrypt(bobSession, m2.ciphertext, m2.iv, m2.messageNum, m2.ratchetKey || null);
  assert.equal(p1, 'first');
  assert.equal(p2, 'second');
});
