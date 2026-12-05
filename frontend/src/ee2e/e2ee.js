/**
 * E2EE session manager for Vybe.
 *
 * Enhanced with X3DH key agreement and Double Ratchet for forward secrecy.
 *
 * Key management:
 *   - Identity key pair (IK): long-term ECDH P-256, stored in IndexedDB
 *   - Signed pre-key (SPK): rotated periodically, uploaded to server
 *   - One-time pre-keys (OPK): pool uploaded to server, consumed per session
 *   - Session state: per-conversation Double Ratchet state persisted in IndexedDB
 *
 * For backward compatibility with existing 1:1 chats, old sessions fall back
 * to the cached session key approach until a new X3DH session is established.
 */

import { API_BASE } from './config/config.js';
import apiService from './services/api.service.js';

import {
    generateECDHKeyPair,
    generateECDSAKeyPair,
    exportECDHPublicKey,
    exportECDHPrivateKey,
    exportECDSAPublicKey,
    exportECDSAPrivateKey,
    importECDHPublicKey,
    importECDHPrivateKey,
    importECDSAPublicKey,
    importECDSAPrivateKey,
    importAESKey,
    exportAESKey,
    deriveConversationKey,
    aesEncrypt,
    aesDecrypt,
    generateFileKey,
    wrapKey,
    unwrapKey,
    encryptFileData,
    decryptFileData,
    bufferToBase64,
    base64ToBuffer,
    uint8ToBase64,
    base64ToUint8
} from './crypto.js';

import {
    generateSignedPreKey,
    verifySignedPreKey,
    generateOneTimePreKeys,
    fetchPreKeyBundle,
    uploadSignedPreKey,
    uploadOneTimePreKeys,
    x3dhInitiate,
    x3dhReceive,
    createSession,
    SessionState,
    ratchetEncrypt,
    ratchetDecrypt
} from './ratchet.js';

const IDB_NAME = 'vybe-e2ee';
const IDB_VER = 3;
const IDB_STORE_KEYS = 'keys';
const IDB_STORE_SESSIONS = 'sessions';
const IDB_STORE_PREKEYS = 'prekeys';

// ─── IndexedDB helpers ───

function openDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, IDB_VER);
        req.onupgradeneeded = (ev) => {
            const db = req.result;
            // All stores key on 'key' because setInDb persists records as
            // { key, value }. v2 wrongly created sessions/prekeys with
            // keyPath 'conversationId'/'keyId', which made every put fail
            // (DataError) in real IndexedDB — pre-keys and sessions were
            // never persisted, breaking X3DH on the receiving side. Delete
            // + recreate on upgrade; the data is re-generable (identity keys
            // live in IDB_STORE_KEYS and survive the migration).
            if (!db.objectStoreNames.contains(IDB_STORE_KEYS)) {
                db.createObjectStore(IDB_STORE_KEYS, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(IDB_STORE_SESSIONS)) {
                db.createObjectStore(IDB_STORE_SESSIONS, { keyPath: 'key' });
            } else if (ev.oldVersion < 3) {
                db.deleteObjectStore(IDB_STORE_SESSIONS);
                db.createObjectStore(IDB_STORE_SESSIONS, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(IDB_STORE_PREKEYS)) {
                db.createObjectStore(IDB_STORE_PREKEYS, { keyPath: 'key' });
            } else if (ev.oldVersion < 3) {
                db.deleteObjectStore(IDB_STORE_PREKEYS);
                db.createObjectStore(IDB_STORE_PREKEYS, { keyPath: 'key' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function getFromDb(store, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const s = tx.objectStore(store);
        const req = s.get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : null);
        req.onerror = () => reject(req.error);
    });
}

async function setInDb(store, key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        const s = tx.objectStore(store);
        s.put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function deleteFromDb(store, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        const s = tx.objectStore(store);
        s.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function getAllFromDb(store) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const s = tx.objectStore(store);
        const req = s.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

// ─── State ───

let identityKeyPair = null;        // { publicKey: CryptoKey, privateKey: CryptoKey } — ECDH for key exchange
let identitySigningKeyPair = null;  // { publicKey: CryptoKey, privateKey: CryptoKey } — ECDSA for signing SPKs
let myUserId = null;
let sessionCache = null;           // Map<conversationId, SessionState>
let sessionCacheDirty = null;      // Set<conversationId> — sessions that need saving

function getCache() {
    if (!sessionCache) sessionCache = new Map();
    return sessionCache;
}

function getDirtySet() {
    if (!sessionCacheDirty) sessionCacheDirty = new Set();
    return sessionCacheDirty;
}

// ─── Initialization ───

/**
 * Initialize E2EE for the current user.
 * Loads or generates identity key pair AND ECDSA signing key pair,
 * uploads public keys and pre-keys.
 *
 * Web Crypto API requires separate keys for ECDH (key exchange) and
 * ECDSA (signing). We maintain both alongside each other:
 *   - identityKeyPair: ECDH P-256 for X3DH key agreement
 *   - identitySigningKeyPair: ECDSA P-256 for signed pre-key signatures
 *
 * @param {string} userId
 * @returns {Promise<{publicKey: string}>}
 */
export async function initE2EE(userId) {
    if (identityKeyPair) return { publicKey: await exportECDHPublicKey(identityKeyPair.publicKey) };
    myUserId = userId;

    // ── Load or generate ECDH identity key pair (for X3DH) ──
    const storedIdentity = await getFromDb(IDB_STORE_KEYS, 'identity-keypair');
    if (storedIdentity) {
        try {
            identityKeyPair = {
                publicKey: await importECDHPublicKey(storedIdentity.publicKey),
                privateKey: await importECDHPrivateKey(storedIdentity.privateKey)
            };
        } catch (e) {
            console.warn('[E2EE] Failed to restore identity keys, generating new:', e);
        }
    }

    if (!identityKeyPair) {
        const kp = await generateECDHKeyPair();
        const pubB64 = await exportECDHPublicKey(kp.publicKey);
        const privB64 = await exportECDHPrivateKey(kp.privateKey);
        await setInDb(IDB_STORE_KEYS, 'identity-keypair', { publicKey: pubB64, privateKey: privB64 });
        identityKeyPair = kp;
    }

    // ── Load or generate ECDSA signing key pair (for SPK signatures) ──
    const storedSigning = await getFromDb(IDB_STORE_KEYS, 'identity-signing-keypair');
    if (storedSigning) {
        try {
            identitySigningKeyPair = {
                publicKey: await importECDSAPublicKey(storedSigning.publicKey),
                privateKey: await importECDSAPrivateKey(storedSigning.privateKey)
            };
        } catch (e) {
            console.warn('[E2EE] Failed to restore signing keys, generating new:', e);
        }
    }

    if (!identitySigningKeyPair) {
        const kp = await generateECDSAKeyPair();
        const pubB64 = await exportECDSAPublicKey(kp.publicKey);
        const privB64 = await exportECDSAPrivateKey(kp.privateKey);
        await setInDb(IDB_STORE_KEYS, 'identity-signing-keypair', { publicKey: pubB64, privateKey: privB64 });
        identitySigningKeyPair = kp;
    }

    // ── Upload both public keys to backend ──
    await uploadIdentityKey(
        await exportECDHPublicKey(identityKeyPair.publicKey),
        await exportECDSAPublicKey(identitySigningKeyPair.publicKey)
    );

    // ── Load existing session cache from IndexedDB ──
    const sessions = await getAllFromDb(IDB_STORE_SESSIONS);
    const cache = getCache();
    for (const entry of sessions) {
        try {
            const session = await SessionState.deserialize(entry.value);
            cache.set(entry.key, session);
        } catch (e) {
            console.warn('[E2EE] Failed to restore session:', entry.key, e);
        }
    }

    // ── Ensure pre-keys exist ──
    await ensurePreKeys();

    const pubKey = await exportECDHPublicKey(identityKeyPair.publicKey);
    return { publicKey: pubKey };
}

async function uploadIdentityKey(ecdhPublicKeyB64, ecdsaPublicKeyB64) {
    const { res } = await apiService.post('/api/keys/upload', {
        identityPublicKey: ecdhPublicKeyB64,
        identitySigningPublicKey: ecdsaPublicKeyB64
    });
    if (!res.ok) throw new Error('Failed to upload identity keys (' + res.status + ')');
}

/**
 * Ensure pre-keys exist. Generate signed pre-key if missing,
 * top up one-time pre-keys if running low.
 *
 * Uses identitySigningKeyPair (ECDSA) to sign the SPK,
 * not the ECDH identity key — Web Crypto cannot cross-use algorithms.
 */
async function ensurePreKeys() {
    if (!identitySigningKeyPair) {
        console.warn('[E2EE] Signing key not available, cannot generate pre-keys');
        return;
    }

    // Check if we have a signed pre-key stored
    let spkStored = await getFromDb(IDB_STORE_PREKEYS, 'signed-prekey');
    if (!spkStored) {
        // Generate and upload signed pre-key
        const spk = await generateSignedPreKey(identitySigningKeyPair.privateKey, Math.floor(Date.now() / 1000));
        await setInDb(IDB_STORE_PREKEYS, 'signed-prekey', { keyId: spk.keyId, publicKey: spk.publicKey, privateKey: spk.privateKey, signature: spk.signature });
        await uploadSignedPreKey({ keyId: spk.keyId, publicKey: spk.publicKey, signature: spk.signature });
    }

    // Top up one-time pre-keys based on the LOCAL pool — the private keys this
    // client can actually use to decrypt. The server count is not a reliable
    // signal: after a fresh login / new device (empty IndexedDB) the server may
    // still hold dozens of OPKs from an older client that consumed none of them
    // locally, and a peer's first message would consume one of those OPKs whose
    // private key we do not have — making the session undecryptable.
    const allPrekeys = await getAllFromDb(IDB_STORE_PREKEYS);
    const localCount = allPrekeys.filter(r => r.key !== 'signed-prekey').length;
    if (localCount < 10) {
        // Generate and upload more
        const startId = Math.floor(Date.now() / 1000) + Math.floor(Math.random() * 10000);
        const newKeys = await generateOneTimePreKeys(20, startId);
        // Store private keys locally
        for (const k of newKeys) {
            await setInDb(IDB_STORE_PREKEYS, 'opk-' + k.keyId, { keyId: k.keyId, privateKey: k.privateKey });
        }
        // Upload public keys
        await uploadOneTimePreKeys(newKeys.map(k => ({ keyId: k.keyId, publicKey: k.publicKey })));
    }
}

// ─── Session Management ───

/**
 * Ensure a ratchet session exists for a conversation.
 * If no session exists, initiates X3DH with the peer.
 *
 * Verifies the peer's signed pre-key signature before using it,
 * preventing MITM attacks on the pre-key bundle.
 *
 * @param {string} conversationId
 * @param {string} peerUserId
 * @returns {Promise<SessionState|null>}
 */
export async function ensureSession(conversationId, peerUserId) {
    const cache = getCache();
    if (cache.has(conversationId)) return cache.get(conversationId);

    // No existing session — initiate X3DH
    try {
        const bundle = await fetchPreKeyBundle(peerUserId);
        if (!bundle || !bundle.identityKey || !bundle.signedPreKey) {
            console.warn('[E2EE] No pre-key bundle available for', peerUserId);
            return null;
        }

        // ═══════════════════════════════════════════════════════════
        // Verify SPK signature against peer's identity signing key
        // ═══════════════════════════════════════════════════════════
        // The pre-key bundle includes the peer's ECDSA signing public key
        // (identitySigningPublicKey). We verify that the SPK was signed
        // by the peer's identity ECDSA key to prevent bundle tampering.
        if (bundle.identitySigningKey) {
            const peerSigningPub = await importECDSAPublicKey(bundle.identitySigningKey);
            const isValid = await verifySignedPreKey(
                peerSigningPub,
                bundle.signedPreKey.publicKey,
                bundle.signedPreKey.signature
            );
            if (!isValid) {
                console.warn('[E2EE] SPK signature verification FAILED for', peerUserId, '— rejecting bundle');
                return null;
            }
        } else {
            console.warn('[E2EE] Peer has no identity signing key, skipping SPK verification for', peerUserId);
        }

        // Import keys
        const ikBPub = await importECDHPublicKey(bundle.identityKey);
        const spkBPub = await importECDHPublicKey(bundle.signedPreKey.publicKey);

        // Generate ephemeral key for X3DH
        const ekPair = await generateECDHKeyPair();

        // Import OPK if available
        let opkBPub = null;
        if (bundle.oneTimePreKey && bundle.oneTimePreKey.publicKey) {
            opkBPub = await importECDHPublicKey(bundle.oneTimePreKey.publicKey);
        }

        // Perform X3DH
        const rootKey = await x3dhInitiate(
            identityKeyPair.privateKey,
            ekPair.privateKey,
            ikBPub,
            spkBPub,
            opkBPub
        );

        // Create session — our DH ratchet key is the X3DH ephemeral key.
        // The first message must reuse it (not a fresh pair) so the receiver
        // derives the same root key against it.
        const session = createSession(rootKey, ekPair, spkBPub);
        session.ratchetFlag = true;
        session._initialRatchet = true;

        // Track which OPK was used (for the first message's usedOpkKeyId header)
        if (bundle.oneTimePreKey && bundle.oneTimePreKey.keyId !== undefined) {
            session._usedOpkKeyId = bundle.oneTimePreKey.keyId;
        }

        cache.set(conversationId, session);
        markDirty(conversationId);

        // Replenish pre-keys if we just consumed one
        ensurePreKeys().catch(e => console.warn('[E2EE] Pre-key replenish failed:', e));

        return session;
    } catch (e) {
        console.error('[E2EE] Failed to establish session:', e);
        return null;
    }
}

/**
 * Handle an incoming X3DH session initiation.
 * Called when we receive a message with a new ratchet key and no prior session.
 * @param {string} conversationId
 * @param {string} fromUserId - The peer's user ID
 * @param {string} ekAPubB64 - The peer's ephemeral public key (used as ratchet key)
 * @param {number|null} usedOpkKeyId - Which of our one-time pre-keys was used
 * @returns {Promise<SessionState|null>}
 */
export async function handleIncomingSession(conversationId, fromUserId, ekAPubB64, usedOpkKeyId) {
    const cache = getCache();
    if (cache.has(conversationId)) return cache.get(conversationId);

    try {
        // Import peer's ephemeral public key (this is their DH ratchet key from X3DH initiation)
        const ekAPub = await importECDHPublicKey(ekAPubB64);

        // Get our signed pre-key key pair. IMPORTANT: our DH ratchet key pair
        // for the first receive MUST be the signed pre-key pair, because the
        // initiator derived the first sending chain against our SPK public key
        // (DH = ECDH(their_ephemeral_priv, our_SPK_pub)). If we generate a fresh
        // random pair here, the chains won't match and the first message cannot
        // be decrypted. After the first DH ratchet both sides swap to fresh pairs.
        const spkStored = await getFromDb(IDB_STORE_PREKEYS, 'signed-prekey');
        if (!spkStored) return null;
        const spkPriv = await importECDHPrivateKey(spkStored.privateKey);
        const spkPub = await importECDHPublicKey(spkStored.publicKey);

        // Get our one-time pre-key private key if one was used
        const getOpkPrivate = async (keyId) => {
            const stored = await getFromDb(IDB_STORE_PREKEYS, 'opk-' + keyId);
            if (stored) {
                await deleteFromDb(IDB_STORE_PREKEYS, 'opk-' + keyId);
                return importECDHPrivateKey(stored.privateKey);
            }
            return null;
        };

        // Fetch Alice's identity key from the backend
        // Backend returns: { success, data: { userId, identityKey } }
        const peerKeyRes = await fetch(API_BASE + '/api/keys/' + fromUserId + '/identity');
        const peerKeyData = await peerKeyRes.json();
        if (!peerKeyData.success || !peerKeyData.data) {
            console.warn('[E2EE] Cannot get peer identity key for', fromUserId);
            return null;
        }
        // Backend returns identityKey from its Map response (Java)
        const peerIdentityKey = peerKeyData.data.identityKey || peerKeyData.data.identityPublicKey;
        if (!peerIdentityKey) {
            console.warn('[E2EE] Peer identity key missing for', fromUserId);
            return null;
        }
        const ikAPub = await importECDHPublicKey(peerIdentityKey);

        // Perform X3DH receiving side
        const rootKey = await x3dhReceive(
            identityKeyPair.privateKey,
            spkPriv,
            ikAPub,
            ekAPub,
            usedOpkKeyId,
            getOpkPrivate
        );

        // Our DH ratchet key pair = the signed pre-key pair (see note above).
        const dhPair = { publicKey: spkPub, privateKey: spkPriv };
        const session = createSession(rootKey, dhPair, ekAPub);
        cache.set(conversationId, session);
        markDirty(conversationId);

        return session;
    } catch (e) {
        console.error('[E2EE] Failed to handle incoming session:', e);
        return null;
    }
}

/**
 * Save all dirty sessions to IndexedDB.
 */
export async function saveSessions() {
    const dirty = getDirtySet();
    if (dirty.size === 0) return;
    for (const convId of dirty) {
        const session = getCache().get(convId);
        if (session) {
            const serialized = await session.serialize();
            await setInDb(IDB_STORE_SESSIONS, convId, serialized);
        }
    }
    dirty.clear();
}

function markDirty(conversationId) {
    getDirtySet().add(conversationId);
    // Auto-save after a short delay
    setTimeout(() => saveSessions(), 500);
}

// ─── Message Encryption / Decryption ───

/**
 * Encrypt a message for a conversation using the Double Ratchet.
 * @param {string} conversationId
 * @param {string} peerUserId
 * @param {string} plaintext
 * @returns {Promise<{ciphertext: string, iv: string, messageNum: number, ratchetKey: string|null}|null>}
 */
export async function encryptMessage(conversationId, peerUserId, plaintext) {
    let session = getCache().get(conversationId);

    // No session — try to establish one via X3DH
    if (!session || !session.CKs) {
        session = await ensureSession(conversationId, peerUserId);
        if (!session) {
            // Fallback: use legacy static session key for backward compatibility
            console.warn('[E2EE] X3DH session establishment failed, falling back to legacy ECDH');
            return encryptMessageLegacy(conversationId, peerUserId, plaintext);
        }
    }

    // Encrypt using the Double Ratchet
    const result = await ratchetEncrypt(session, plaintext, session.ratchetFlag);

    // Include usedOpkKeyId in the first message so receiver knows which OPK to use
    if (session._usedOpkKeyId !== undefined) {
        result.usedOpkKeyId = session._usedOpkKeyId;
        delete session._usedOpkKeyId;
    }

    markDirty(conversationId);
    return result;
}

/**
 * Decrypt a message using the Double Ratchet.
 * @param {string} conversationId
 * @param {string} peerUserId
 * @param {string} ciphertextB64
 * @param {string} ivB64
 * @param {number} messageNum
 * @param {string|null} ratchetKeyB64
 * @returns {Promise<string|null>}
 */
export async function decryptMessage(conversationId, peerUserId, ciphertextB64, ivB64, messageNum, ratchetKeyB64, usedOpkKeyId) {
    let session = getCache().get(conversationId);

    // If no session but we have a ratchet key, handle incoming X3DH
    if (!session && ratchetKeyB64) {
        session = await handleIncomingSession(conversationId, peerUserId, ratchetKeyB64, usedOpkKeyId !== undefined ? usedOpkKeyId : null);
    }

    // Try ratchet decrypt if session exists
    if (session) {
        const plaintext = await ratchetDecrypt(session, ciphertextB64, ivB64, messageNum, ratchetKeyB64);
        if (plaintext !== null) {
            markDirty(conversationId);
            return plaintext;
        }
        console.warn('[E2EE] Ratchet decrypt failed, trying legacy fallback');
    }

    // Fallback: legacy ECDH decryption (handles old messages + failed X3DH init)
    const legacyPlaintext = await decryptMessageLegacy(conversationId, peerUserId, ciphertextB64, ivB64);
    if (legacyPlaintext !== null) {
        return legacyPlaintext;
    }

    console.warn('[E2EE] All decryption methods failed for conversation', conversationId);
    return null;
}

/**
 * Fetch a peer's static ECDH public key (for legacy fallback).
 * @param {string} userId
 * @returns {Promise<string|null>}
 */
async function fetchPeerPublicKey(userId) {
    try {
        const res = await fetch(API_BASE + '/api/keys/' + userId + '/identity');
        const data = await res.json();
        if (data.success && data.data) {
            const key = data.data.identityKey || data.data.identityPublicKey;
            if (key) return key;
        }
    } catch {}
    return null;
}

// ─── Backward Compatibility: Static Session Key ───

/**
 * Legacy: ensure a static session key exists (for backward compat with old messages).
 * Falls back to this if X3DH session establishment fails.
 * @param {string} conversationId
 * @param {string} peerUserId
 * @returns {Promise<CryptoKey|null>}
 */
export async function ensureSessionKey(conversationId, peerUserId) {
    if (!identityKeyPair) return null;

    // Check if we have a cached legacy session key
    const cachedKey = await getFromDb(IDB_STORE_KEYS, 'legacy-key-' + conversationId);
    if (cachedKey) {
        try {
            return await importAESKey(cachedKey);
        } catch {}
    }

    // Derive new legacy key
    const peerKeyB64 = await fetchPeerPublicKey(peerUserId);
    if (!peerKeyB64) return null;
    try {
        const peerPublicKey = await importECDHPublicKey(peerKeyB64);
        const key = await deriveConversationKey(identityKeyPair.privateKey, peerPublicKey, conversationId);
        // Cache it for future use
        const exported = await exportAESKey(key);
        await setInDb(IDB_STORE_KEYS, 'legacy-key-' + conversationId, exported);
        return key;
    } catch { return null; }
}

/**
 * Legacy fallback: encrypt using old static ECDH-derived key.
 * Uses directly imported functions (no dynamic imports needed).
 * @private
 */
async function encryptMessageLegacy(conversationId, peerUserId, plaintext) {
    const key = await ensureSessionKey(conversationId, peerUserId);
    if (!key) return null;
    const { ciphertext, iv } = await aesEncrypt(key, plaintext);
    return { ciphertext: uint8ToBase64(ciphertext), iv: uint8ToBase64(iv), _legacy: true };
}

/**
 * Legacy fallback: decrypt using old static ECDH-derived key.
 * Uses directly imported functions (no dynamic imports needed).
 * @private
 */
async function decryptMessageLegacy(conversationId, peerUserId, ciphertextB64, ivB64) {
    const key = await ensureSessionKey(conversationId, peerUserId);
    if (!key) return null;
    try {
        return await aesDecrypt(key, base64ToUint8(ciphertextB64), base64ToUint8(ivB64));
    } catch { return null; }
}

export function invalidateSessionKey(conversationId) {
    getCache().delete(conversationId);
    deleteFromDb(IDB_STORE_SESSIONS, conversationId);
    deleteFromDb(IDB_STORE_KEYS, 'legacy-key-' + conversationId);
}

// ─── File Encryption / Decryption ───

export async function encryptFile(conversationId, peerUserId, file) {
    const session = getCache().get(conversationId);
    if (!session) {
        const s = await ensureSession(conversationId, peerUserId);
        if (!s) return null;
    }

    // Use directly imported functions (no dynamic imports)
    const legacyKey = await ensureSessionKey(conversationId, peerUserId);
    if (!legacyKey) return null;

    const fileKey = await generateFileKey();
    const fileData = await file.arrayBuffer();
    const encryptedBlob = await encryptFileData(fileKey, fileData);
    const { wrappedKey, iv } = await wrapKey(legacyKey, fileKey);

    return {
        encryptedBlob,
        wrappedKey: uint8ToBase64(wrappedKey),
        fileIv: uint8ToBase64(iv)
    };
}

export async function decryptFile(conversationId, peerUserId, encryptedData, wrappedKeyB64, fileIvB64) {
    // Use directly imported functions (no dynamic imports)
    const legacyKey = await ensureSessionKey(conversationId, peerUserId);
    if (!legacyKey) return null;

    try {
        const wrappedKey = base64ToUint8(wrappedKeyB64);
        const fileIv = base64ToUint8(fileIvB64);
        const fileKey = await unwrapKey(legacyKey, wrappedKey, fileIv);
        return decryptFileData(fileKey, encryptedData);
    } catch { return null; }
}

// ─── Clear ───

/**
 * Clear in-memory E2EE state (call on logout). Keeps IndexedDB intact.
 */
export async function clearE2EE() {
    identityKeyPair = null;
    identitySigningKeyPair = null;
    myUserId = null;
    if (sessionCache) sessionCache.clear();
    if (sessionCacheDirty) sessionCacheDirty.clear();
}

export default {
    initE2EE,
    ensureSession,
    ensureSessionKey,
    invalidateSessionKey,
    encryptMessage,
    decryptMessage,
    encryptFile,
    decryptFile,
    saveSessions,
    clearE2EE
};
