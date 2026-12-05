/**
 * X3DH + Double Ratchet for Vybe E2EE.
 *
 * Implements a simplified Signal Protocol-style key agreement and ratchet:
 *
 * X3DH (Extended Triple Diffie-Hellman):
 *   - Uses identity keys (IK), signed pre-keys (SPK), and one-time pre-keys (OPK)
 *   - Establishes a shared secret with forward secrecy via ephemeral keys
 *   - Produces a Root Key (RK) to seed the Double Ratchet
 *
 * Double Ratchet:
 *   - Symmetric ratchet: chain keys evolve per message (forward secrecy)
 *   - DH ratchet: new ephemeral keys mixed in periodically (break-in recovery)
 *   - Each message gets a unique message key derived from the chain key
 *
 * Key hierarchy per session:
 *   Root Key (RK) → DH ratchet → Chain Keys (CKs, CKr) → Message Keys (MK)
 *
 * @module ratchet
 */

import { API_BASE } from './config/config.js';
import apiService from './services/api.service.js';

import {
    generateECDHKeyPair,
    importECDHPublicKey,
    importECDHPrivateKey,
    exportECDHPublicKey,
    exportECDHPrivateKey,
    importECDSAPublicKey,
    importECDSAPrivateKey,
    deriveSharedSecret,
    hkdf,
    hmacSha256,
    aesEncrypt,
    aesDecrypt,
    generateAESKey,
    exportAESKey,
    importAESKey,
    bufferToBase64,
    base64ToBuffer,
    uint8ToBase64,
    base64ToUint8
} from './crypto.js';

const AES_KEY_LEN = 32; // 256 bits
const MAX_MESSAGE_NUMBER = 2147483647; // 2^31 - 1 — chain must be replaced before overflow

// ─── X3DH Key Agreement ─────────────────────────────────────────────────

/**
 * Generate a signed pre-key bundle for upload.
 * Creates a new ECDH P-256 key pair and signs the public key with the ECDSA signing key.
 *
 * Web Crypto requires separate algorithm-specific keys: ECDH for key exchange,
 * ECDSA for signing. The ECDSA signing key is the identity's "signing" component.
 *
 * @param {CryptoKey} signingPrivateKey - The user's ECDSA private key (for signing SPK)
 * @param {number} keyId - Numeric identifier for this pre-key
 * @returns {Promise<{keyId: number, publicKey: string, signature: string, privateKey: string}>}
 */
export async function generateSignedPreKey(signingPrivateKey, keyId) {
    const spkPair = await generateECDHKeyPair();
    const spkPublicB64 = await exportECDHPublicKey(spkPair.publicKey);
    const spkPrivateB64 = await exportECDHPrivateKey(spkPair.privateKey);

    // Sign the SPK public key with the ECDSA signing private key
    const spkiBytes = base64ToBuffer(spkPublicB64);
    const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: { name: 'SHA-256' } },
        signingPrivateKey,
        spkiBytes
    );

    return {
        keyId,
        publicKey: spkPublicB64,
        signature: bufferToBase64(signature),
        privateKey: spkPrivateB64
    };
}

/**
 * Verify a signed pre-key's signature against the signing public key.
 * @param {CryptoKey} signingPublicKey - The peer's ECDSA public key (for verifying)
 * @param {string} spkPublicB64 - The signed pre-key public key in base64
 * @param {string} signatureB64 - The signature in base64
 * @returns {Promise<boolean>}
 */
export async function verifySignedPreKey(signingPublicKey, spkPublicB64, signatureB64) {
    try {
        const spkiBytes = base64ToBuffer(spkPublicB64);
        const sigBytes = base64ToBuffer(signatureB64);
        return await crypto.subtle.verify(
            { name: 'ECDSA', hash: { name: 'SHA-256' } },
            signingPublicKey,
            sigBytes,
            spkiBytes
        );
    } catch {
        return false;
    }
}

/**
 * Generate a batch of one-time pre-keys.
 * @param {number} count - Number of keys to generate
 * @param {number} startId - Starting key ID
 * @returns {Promise<Array<{keyId: number, publicKey: string, privateKey: string}>>}
 */
export async function generateOneTimePreKeys(count, startId = 0) {
    const keys = [];
    for (let i = 0; i < count; i++) {
        const kp = await generateECDHKeyPair();
        keys.push({
            keyId: startId + i,
            publicKey: await exportECDHPublicKey(kp.publicKey),
            privateKey: await exportECDHPrivateKey(kp.privateKey)
        });
    }
    return keys;
}

/**
 * X3DH: Perform the 4 DH operations and derive the initial shared secret.
 *
 * As the initiator (Alice):
 *   SK = HKDF( DH1(IK_A, SPK_B) || DH2(EK_A, IK_B) || DH3(EK_A, SPK_B) || DH4(EK_A, OPK_B) )
 *
 * NOTE: Caller MUST verify `spkBPub` is signed by `ikBPub` BEFORE calling this.
 *
 * @param {CryptoKey} ikPriv - Initiator's identity private key
 * @param {CryptoKey} ekPriv - Initiator's ephemeral private key
 * @param {CryptoKey} ikBPub - Recipient's identity public key
 * @param {CryptoKey} spkBPub - Recipient's signed pre-key public key (verify signature first!)
 * @param {CryptoKey|null} opkBPub - Recipient's one-time pre-key public key (optional)
 * @returns {Promise<ArrayBuffer>} - The 32-byte shared secret (Root Key)
 */
export async function x3dhInitiate(ikPriv, ekPriv, ikBPub, spkBPub, opkBPub) {
    const dh1 = await deriveSharedSecret(ikPriv, spkBPub);
    const dh2 = await deriveSharedSecret(ekPriv, ikBPub);
    const dh3 = await deriveSharedSecret(ekPriv, spkBPub);

    // Concatenate DH outputs
    const totalLen = (opkBPub ? 4 : 3) * 32;
    const combined = new Uint8Array(totalLen);
    combined.set(new Uint8Array(dh1), 0);
    combined.set(new Uint8Array(dh2), 32);
    combined.set(new Uint8Array(dh3), 64);
    if (opkBPub) {
        const dh4 = await deriveSharedSecret(ekPriv, opkBPub);
        combined.set(new Uint8Array(dh4), 96);
    }

    // HKDF-extract with zero salt to produce the Root Key
    const salt = new Uint8Array(32); // zero salt
    const info = new TextEncoder().encode('vybe-x3dh-v1');
    return hkdf(combined, salt, info, 32);
}

/**
 * X3DH: Receiving side — derive the same shared secret.
 *
 * For Bob receiving from Alice:
 *   DH1 = DH(SPK_B_priv, IK_A_pub)
 *   DH2 = DH(IK_B_priv, EK_A_pub)
 *   DH3 = DH(SPK_B_priv, EK_A_pub)
 *   DH4 = DH(OPK_B_priv, EK_A_pub)  [if OPK used]
 *
 * @param {CryptoKey} ikBPriv - Recipient's (Bob's) identity private key
 * @param {CryptoKey} spkPriv - Recipient's signed pre-key private key
 * @param {CryptoKey} ikAPub - Initiator's (Alice's) identity public key
 * @param {CryptoKey} ekAPub - Initiator's ephemeral public key (from the message)
 * @param {number|null} usedOpkKeyId - Key ID of the OPK used (null if none)
 * @param {function} getOpkPrivate - Async callback(keyId) => CryptoKey | null to retrieve OPK private key
 * @returns {Promise<ArrayBuffer>} - The 32-byte Root Key
 */
export async function x3dhReceive(ikBPriv, spkPriv, ikAPub, ekAPub, usedOpkKeyId, getOpkPrivate) {
    // For Bob receiving from Alice:
    // DH1 = DH(SPK_B_priv, IK_A_pub)  — ECDH is symmetric: DH(priv_A, pub_B) = DH(priv_B, pub_A)
    // DH2 = DH(IK_B_priv, EK_A_pub)
    // DH3 = DH(SPK_B_priv, EK_A_pub)
    // DH4 = DH(OPK_B_priv, EK_A_pub) if OPK used

    const dh1 = await deriveSharedSecret(spkPriv, ikAPub);
    const dh2 = await deriveSharedSecret(ikBPriv, ekAPub);
    const dh3 = await deriveSharedSecret(spkPriv, ekAPub);

    const totalLen = (usedOpkKeyId !== null ? 4 : 3) * 32;
    const combined = new Uint8Array(totalLen);
    combined.set(new Uint8Array(dh1), 0);
    combined.set(new Uint8Array(dh2), 32);
    combined.set(new Uint8Array(dh3), 64);

    if (usedOpkKeyId !== null) {
        const opkPriv = await getOpkPrivate(usedOpkKeyId);
        if (!opkPriv) {
            // The initiator DID use a one-time pre-key; without its private key
            // DH4 cannot be computed. Zero-padding here would silently derive a
            // wrong root key and every later decrypt would fail opaquely — fail
            // loudly instead so the caller can surface a clear error.
            throw new Error('[x3dhReceive] One-time pre-key ' + usedOpkKeyId + ' not available locally');
        }
        const dh4 = await deriveSharedSecret(opkPriv, ekAPub);
        combined.set(new Uint8Array(dh4), 96);
    }

    const salt = new Uint8Array(32); // zero salt
    const info = new TextEncoder().encode('vybe-x3dh-v1');
    return hkdf(combined, salt, info, 32);
}

// ─── Double Ratchet ─────────────────────────────────────────────────────

/**
 * Create a Double Ratchet session state.
 *
 * @param {ArrayBuffer} rootKey - The 32-byte Root Key from X3DH
 * @param {CryptoKeyPair} dhRatchetPair - Our current DH ratchet key pair
 * @param {CryptoKey|null} theirRatchetPublic - Their current ratchet public key (null for initiator)
 * @returns {SessionState}
 */
export function createSession(rootKey, dhRatchetPair, theirRatchetPublic) {
    return new SessionState(rootKey, dhRatchetPair, theirRatchetPublic);
}

/**
 * Session state class for the Double Ratchet.
 * Tracks all state needed for encrypting/decrypting a conversation.
 */
export class SessionState {
    constructor(rootKey, dhRatchetPair, theirRatchetPublic) {
        this.RK = new Uint8Array(rootKey);       // Root Key (32 bytes)
        this.DHRs = dhRatchetPair;               // Our DH ratchet key pair (CryptoKeyPair)
        this.DHRr = theirRatchetPublic;           // Their DH ratchet public key (CryptoKey|null)
        this.CKs = null;                          // Sending chain key (Uint8Array|null)
        this.CKr = null;                          // Receiving chain key (Uint8Array|null)
        this.Ns = 0;                              // Number of sent messages in current sending chain
        this.Nr = 0;                              // Number of received messages in current receiving chain
        this.skippedMKs = new Map();              // Skipped message keys: "pubKeyHex_msgNum" → CryptoKey
        this.skippedOrder = [];                    // Keys in insertion order for LRU eviction
        this.ratchetFlag = true;                  // Whether we should do a DH ratchet on next send
        this.maxSkip = 100;                       // Max skipped message keys to store
    }

    /**
     * Serialize this session to a plain object for IndexedDB storage.
     * @returns {Promise<Object>}
     */
    async serialize() {
        const skipped = {};
        // Convert skipped MKs Map to serializable form
        for (const [key, mkey] of this.skippedMKs) {
            skipped[key] = await exportAESKey(mkey);
        }
        return {
            RK: uint8ToBase64(this.RK),
            DHRs: {
                publicKey: await exportECDHPublicKey(this.DHRs.publicKey),
                privateKey: await exportECDHPrivateKey(this.DHRs.privateKey)
            },
            DHRr: this.DHRr ? await exportECDHPublicKey(this.DHRr) : null,
            CKs: this.CKs ? uint8ToBase64(this.CKs) : null,
            CKr: this.CKr ? uint8ToBase64(this.CKr) : null,
            Ns: this.Ns,
            Nr: this.Nr,
            skippedMKs: skipped,
            maxSkip: this.maxSkip
        };
    }

    /**
     * Deserialize a session from stored data.
     * @param {Object} data
     * @returns {Promise<SessionState>}
     */
    static async deserialize(data) {
        const DHRsPub = await importECDHPublicKey(data.DHRs.publicKey);
        const DHRsPriv = await importECDHPrivateKey(data.DHRs.privateKey);
        const DHRr = data.DHRr ? await importECDHPublicKey(data.DHRr) : null;

        const session = Object.create(SessionState.prototype);
        session.RK = base64ToUint8(data.RK);
        session.DHRs = { publicKey: DHRsPub, privateKey: DHRsPriv };
        session.DHRr = DHRr;
        session.CKs = data.CKs ? base64ToUint8(data.CKs) : null;
        session.CKr = data.CKr ? base64ToUint8(data.CKr) : null;
        session.Ns = data.Ns || 0;
        session.Nr = data.Nr || 0;
        session.skippedMKs = new Map();
        session.skippedOrder = [];
        for (const [key, val] of Object.entries(data.skippedMKs || {})) {
            session.skippedMKs.set(key, await importAESKey(val));
            session.skippedOrder.push(key);
        }
        session.maxSkip = data.maxSkip || 100;
        session.ratchetFlag = data.CKs === null; // need ratchet if no sending chain
        return session;
    }
}

/**
 * Derive the next message key from a chain key, and ratchet the chain key forward.
 * @param {Uint8Array} chainKey - Current 32-byte chain key
 * @returns {Promise<{messageKey: CryptoKey, chainKey: Uint8Array}>}
 */
async function deriveMessageKey(chainKey) {
    // MK = HMAC-SHA256(CK, 0x01) → imported as AES key
    const mkBytes = await hmacSha256(chainKey, new Uint8Array([0x01]));
    const mkImported = await crypto.subtle.importKey(
        'raw', mkBytes,
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
    );
    // CK = HMAC-SHA256(CK, 0x00)
    const nextCk = new Uint8Array(await hmacSha256(chainKey, new Uint8Array([0x00])));
    return { messageKey: mkImported, chainKey: nextCk };
}

/**
 * Perform a DH ratchet: derive new root and chain keys using ECDH.
 * Called when we receive a new ratchet public key from the peer.
 *
 * @param {SessionState} session
 * @returns {Promise<void>}
 */
async function dhRatchet(session) {
    // DH = ECDH(our_DHR_private, their_DHR_public)
    const dhOut = await deriveSharedSecret(session.DHRs.privateKey, session.DHRr);

    // RK, CK = HKDF(RK, DH)
    const salt = new Uint8Array(session.RK);
    const info = new TextEncoder().encode('vybe-dh-ratchet-v1');
    const output = await hkdf(new Uint8Array(dhOut), salt, info, 64);
    const newRK = new Uint8Array(output.slice(0, 32));
    const newCK = new Uint8Array(output.slice(32, 64));

    session.RK = newRK;

    // Swap roles: the receiving chain becomes the old CK (if any), send chain is new
    if (session.CKr) {
        // In a proper implementation, we'd store the old receive chain for out-of-order messages
    }
    session.CKs = newCK;      // new sending chain
    session.Ns = 0;
    session.Nr = 0;
    session.ratchetFlag = false;
}

/**
 * Encrypt a message using the sending chain (Double Ratchet).
 *
 * @param {SessionState} session - The session state (mutated)
 * @param {string} plaintext - Message to encrypt
 * @param {boolean} [doRatchet=false] - Force a DH ratchet before encrypting
 * @returns {Promise<{ciphertext: string, iv: string, ratchetKey: string|null, messageNum: number}|null>}
 *   ratchetKey: our new DH ratchet public key (base64) if a ratchet occurred, else null
 *   messageNum: the message number in the current sending chain
 */
export async function ratchetEncrypt(session, plaintext, doRatchet = false) {
    // Reject if sending chain is exhausted (safety against overflow)
    if (session.Ns >= MAX_MESSAGE_NUMBER) {
        console.error('[Ratchet] Sending chain exhausted, need new session');
        return null;
    }
    // Perform DH ratchet if needed (every N messages or on first send).
    // Track whether a ratchet actually happened in THIS call: the header must
    // advertise the new key whenever we ratcheted, even if the trigger was the
    // internal ratchetFlag rather than the doRatchet argument (otherwise the
    // peer would try to decrypt a new chain with the old key and fail).
    let didRatchet = false;
    if (doRatchet || session.ratchetFlag) {
        didRatchet = true;
        if (session._initialRatchet) {
            // FIRST SEND after X3DH: reuse the X3DH ephemeral key pair as our
            // DH ratchet key pair. The receiver derives the root key against
            // this exact public key (it arrives in the message header), so a
            // fresh key here would silently break the session.
            session._initialRatchet = false;
        } else {
            // Subsequent ratchets: generate a fresh DH ratchet key pair
            session.DHRs = await generateECDHKeyPair();
        }
        if (session.DHRr) {
            await dhRatchet(session);
        } else {
            // First send — no DH ratchet yet, but set up sending chain
            session.ratchetFlag = false;
        }
    }

    if (!session.CKs) {
        // Initialize sending chain from root key using a self-ratchet
        const salt = new Uint8Array(32);
        const info = new TextEncoder().encode('vybe-init-send-v1');
        const output = await hkdf(session.RK, salt, info, 64);
        session.RK = new Uint8Array(output.slice(0, 32));
        session.CKs = new Uint8Array(output.slice(32, 64));
    }

    // Derive message key and ratchet chain forward
    if (!session.CKs) {
        console.error('[Ratchet] No sending chain key available');
        return null;
    }
    const { messageKey, chainKey } = await deriveMessageKey(session.CKs);
    session.CKs = chainKey;
    const msgNum = session.Ns;
    session.Ns++;

    // Encrypt with message key
    const { ciphertext, iv } = await aesEncrypt(messageKey, plaintext);

    const result = {
        ciphertext: uint8ToBase64(ciphertext),
        iv: uint8ToBase64(iv),
        messageNum: msgNum
    };

    // Include our ratchet key if we generated a new one
    if (didRatchet) {
        result.ratchetKey = await exportECDHPublicKey(session.DHRs.publicKey);
    }

    return result;
}

/**
 * Decrypt a message using the receiving chain (Double Ratchet).
 *
 * @param {SessionState} session - The session state (mutated)
 * @param {string} ciphertextB64
 * @param {string} ivB64
 * @param {number} messageNum - Message number from sender
 * @param {string|null} ratchetKeyB64 - Sender's new ratchet key (if ratcheted)
 * @returns {Promise<string|null>} - Decrypted plaintext or null on failure
 */
export async function ratchetDecrypt(session, ciphertextB64, ivB64, messageNum, ratchetKeyB64) {
    // Reject out-of-range message numbers
    if (messageNum < 0 || messageNum > MAX_MESSAGE_NUMBER) {
        console.error('[Ratchet] Invalid message number:', messageNum);
        return null;
    }

    // If the sender has a new ratchet key, perform a DH ratchet
    if (ratchetKeyB64) {
        // Store current receive chain keys for skipped messages before ratcheting
        if (session.CKr && messageNum > session.Nr) {
            await skipMessageKeys(session, session.CKr, session.Nr, messageNum);
        }

        // Import their new ratchet key
        session.DHRr = await importECDHPublicKey(ratchetKeyB64);
        session.Nr = 0;
        session.Ns = 0;

        // Derive the shared secret against THEIR new ratchet key.
        // The resulting chain is the chain they will encrypt with, so it becomes
        // our RECEIVING chain (CKr). Our own sending chain (CKs) stays untouched
        // so we can still encrypt in the current ratchet.
        await dhRatchet(session);
        session.CKr = session.CKs;
        session.CKs = null;

        // Ratchet again on our next send so our reply mixes a fresh DH key that
        // they can derive against (mirrors the initiator's first-message flow).
        session.ratchetFlag = true;
    }

    // If we have no receiving chain, try to use the sending chain (first message)
    if (!session.CKr && session.CKs) {
        session.CKr = session.CKs;
        session.CKs = null;
    }

    if (!session.CKr) {
        console.error('[Ratchet] No receiving chain available');
        return null;
    }

    // Handle skipped (out-of-order) messages
    if (messageNum < session.Nr) {
        // Look up in skipped message keys
        const lookupKey = (session.DHRr ? await exportECDHPublicKey(session.DHRr) : 'init') + '_' + messageNum;
        const mk = session.skippedMKs.get(lookupKey);
        if (mk) {
            session.skippedMKs.delete(lookupKey);
            removeSkippedOrderEntry(session, lookupKey);
            return decryptWithKey(mk, ciphertextB64, ivB64);
        }
        return null;
    }

    // Skip messages that were never received
    if (messageNum > session.Nr) {
        await skipMessageKeys(session, session.CKr, session.Nr, messageNum);
        session.Nr = messageNum;
    }

    // Derive the message key
    const { messageKey, chainKey } = await deriveMessageKey(session.CKr);
    session.CKr = chainKey;
    session.Nr++;

    return decryptWithKey(messageKey, ciphertextB64, ivB64);
}

/**
 * Remove an entry from the skippedOrder LRU tracking array.
 * @private
 */
function removeSkippedOrderEntry(session, lookupKey) {
    const idx = session.skippedOrder.indexOf(lookupKey);
    if (idx !== -1) {
        session.skippedOrder.splice(idx, 1);
    }
}

/**
 * Evict the oldest skipped message key when the cache is full.
 * @private
 */
function evictSkippedKey(session) {
    while (session.skippedMKs.size > 0 && session.skippedMKs.size >= session.maxSkip) {
        const oldest = session.skippedOrder.shift();
        if (!oldest) break;
        session.skippedMKs.delete(oldest);
    }
}

/**
 * Store skipped message keys for out-of-order messages.
 * Evicts the oldest entries when cache is full (LFU-style via insertion order).
 * @private
 */
async function skipMessageKeys(session, chainKey, from, to) {
    let ck = chainKey;
    for (let i = from; i < to; i++) {
        // Evict oldest if needed before adding
        if (session.skippedMKs.size >= session.maxSkip) {
            evictSkippedKey(session);
        }

        const { messageKey, chainKey: nextCk } = await deriveMessageKey(ck);
        ck = nextCk;
        const lookupKey = (session.DHRr ? await exportECDHPublicKey(session.DHRr) : 'init') + '_' + i;
        session.skippedMKs.set(lookupKey, messageKey);
        session.skippedOrder.push(lookupKey);
    }
}

/**
 * Decrypt with a given AES key.
 * @private
 */
async function decryptWithKey(key, ciphertextB64, ivB64) {
    try {
        const ciphertext = base64ToUint8(ciphertextB64);
        const iv = base64ToUint8(ivB64);
        return await aesDecrypt(key, ciphertext, iv);
    } catch (e) {
        console.error('[Ratchet] Decryption failed:', e);
        return null;
    }
}

// ─── Pre-Key Management ─────────────────────────────────────────────────

/**
 * Fetch another user's X3DH pre-key bundle from the backend.
 * Normalizes the backend API response (which uses snake_case keys)
 * to the frontend's expected camelCase format.
 *
 * Backend returns: { identityPublicKey, signedPrekey, signedPrekeySignature, oneTimePrekey }
 * Frontend expects: { identityKey, signedPreKey: { publicKey, signature }, oneTimePreKey: { publicKey } }
 *
 * @param {string} userId
 * @returns {Promise<{identityKey: string, signedPreKey: {publicKey: string, signature: string}, oneTimePreKey: {publicKey: string, keyId: number}|null}|null>}
 */
export async function fetchPreKeyBundle(userId) {
    try {
        const res = await fetch(API_BASE + '/api/keys/' + userId);
        const data = await res.json();
        if (data.success && data.data) {
            const d = data.data;
            return {
                identityKey: d.identityPublicKey,
                identitySigningKey: d.identitySigningPublicKey,
                signedPreKey: {
                    publicKey: d.signedPrekey,
                    signature: d.signedPrekeySignature,
                    keyId: d.signedPrekeyId || 0
                },
                oneTimePreKey: d.oneTimePrekey ? {
                    publicKey: d.oneTimePrekey,
                    keyId: d.oneTimePrekeyId || 0
                } : null
            };
        }
        return null;
    } catch (e) {
        console.warn('[Ratchet] Failed to fetch pre-key bundle:', e);
        return null;
    }
}

/**
 * Upload the user's signed pre-key to the backend.
 * @param {Object} spk - { keyId, publicKey, signature }
 */
export async function uploadSignedPreKey(spk) {
    const { res } = await apiService.post('/api/keys/upload', {
        signedPrekey: spk.publicKey,
        signedPrekeySignature: spk.signature
    });
    if (!res.ok) throw new Error('Failed to upload signed pre-key (' + res.status + ')');
}

/**
 * Upload a batch of one-time pre-keys to the backend.
 * @param {Array<{keyId: number, publicKey: string}>} keys
 */
export async function uploadOneTimePreKeys(keys) {
    if (keys.length === 0) return;
    // Send "keyId:publicKey" so the backend can return the consumed key's ID
    // in the bundle. Without it, the receiver cannot find the matching OPK
    // private key and X3DH DH4 fails, breaking the session.
    const { res } = await apiService.post('/api/keys/upload', {
        oneTimePrekeys: keys.map(k => k.keyId + ':' + k.publicKey)
    });
    if (!res.ok) throw new Error('Failed to upload one-time pre-keys (' + res.status + ')');
}

/**
 * Check remaining one-time pre-key count.
 * @returns {Promise<number>}
 */
export async function getOneTimePreKeyCount() {
    try {
        const res = await fetch(API_BASE + '/api/keys/one-time/count');
        const data = await res.json();
        if (data.success && data.data) return data.data.count || 0;
    } catch {}
    return 0;
}

export default {
    generateSignedPreKey,
    verifySignedPreKey,
    generateOneTimePreKeys,
    x3dhInitiate,
    x3dhReceive,
    createSession,
    SessionState,
    ratchetEncrypt,
    ratchetDecrypt,
    fetchPreKeyBundle,
    uploadSignedPreKey,
    uploadOneTimePreKeys,
    getOneTimePreKeyCount
};
