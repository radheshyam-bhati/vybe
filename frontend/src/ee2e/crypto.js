/**
 * Crypto utilities for Vybe using the Web Crypto API.
 * AES-GCM for message/file encryption, ECDH P-256 for key exchange.
 */

const AES_ALG = 'AES-GCM';
const AES_LEN = 256;
const IV_LEN = 12;
const ECDH_CURVE = 'P-256';

// ─── AES-GCM ───

/**
 * Generate a new AES-GCM encryption key.
 * @returns {Promise<CryptoKey>}
 */
export async function generateAESKey() {
    return crypto.subtle.generateKey(
        { name: AES_ALG, length: AES_LEN },
        true,
        ['encrypt', 'decrypt']
    );
}

/**
 * Export a raw AES CryptoKey to base64.
 * @param {CryptoKey} key
 * @returns {Promise<string>}
 */
export async function exportAESKey(key) {
    const raw = await crypto.subtle.exportKey('raw', key);
    return bufferToBase64(raw);
}

/**
 * Import a raw AES key from base64.
 * @param {string} base64
 * @returns {Promise<CryptoKey>}
 */
export async function importAESKey(base64) {
    const raw = base64ToBuffer(base64);
    return crypto.subtle.importKey(
        'raw', raw,
        { name: AES_ALG, length: AES_LEN },
        true,
        ['encrypt', 'decrypt']
    );
}

/**
 * Encrypt plaintext using AES-GCM with a random IV.
 * @param {CryptoKey} key
 * @param {string|Uint8Array} plaintext — string or bytes
 * @returns {Promise<{ciphertext: Uint8Array, iv: Uint8Array}>}
 */
export async function aesEncrypt(key, plaintext) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
    const data = typeof plaintext === 'string'
        ? new TextEncoder().encode(plaintext)
        : plaintext;
    const encrypted = await crypto.subtle.encrypt(
        { name: AES_ALG, iv }, key, data
    );
    return { ciphertext: new Uint8Array(encrypted), iv };
}

/**
 * Decrypt ciphertext using AES-GCM.
 * @param {CryptoKey} key
 * @param {BufferSource} ciphertext
 * @param {Uint8Array} iv
 * @returns {Promise<string>} decoded text
 */
export async function aesDecrypt(key, ciphertext, iv) {
    const decrypted = await crypto.subtle.decrypt(
        { name: AES_ALG, iv }, key, ciphertext
    );
    return new TextDecoder().decode(decrypted);
}

/**
 * Decrypt ciphertext to raw bytes (for files).
 * @param {CryptoKey} key
 * @param {BufferSource} ciphertext
 * @param {Uint8Array} iv
 * @returns {Promise<Uint8Array>}
 */
export async function aesDecryptBytes(key, ciphertext, iv) {
    const decrypted = await crypto.subtle.decrypt(
        { name: AES_ALG, iv }, key, ciphertext
    );
    return new Uint8Array(decrypted);
}

// ─── ECDH (P-256) Key Exchange ───

/**
 * Generate an ECDH P-256 key pair.
 * @returns {Promise<CryptoKeyPair>}
 */
export async function generateECDHKeyPair() {
    return crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: ECDH_CURVE },
        true,
        ['deriveKey', 'deriveBits']
    );
}

/**
 * Export ECDH public key to base64 (SPKI format).
 * @param {CryptoKey} publicKey
 * @returns {Promise<string>}
 */
export async function exportECDHPublicKey(publicKey) {
    const spki = await crypto.subtle.exportKey('spki', publicKey);
    return bufferToBase64(spki);
}

/**
 * Import ECDH public key from base64 (SPKI format).
 * @param {string} base64
 * @returns {Promise<CryptoKey>}
 */
export async function importECDHPublicKey(base64) {
    const spki = base64ToBuffer(base64);
    return crypto.subtle.importKey(
        'spki', spki,
        { name: 'ECDH', namedCurve: ECDH_CURVE },
        true,
        []
    );
}

/**
 * Export ECDH private key to base64 (PKCS8 format).
 * @param {CryptoKey} privateKey
 * @returns {Promise<string>}
 */
export async function exportECDHPrivateKey(privateKey) {
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', privateKey);
    return bufferToBase64(pkcs8);
}

/**
 * Import ECDH private key from base64 (PKCS8 format).
 * @param {string} base64
 * @returns {Promise<CryptoKey>}
 */
export async function importECDHPrivateKey(base64) {
    const pkcs8 = base64ToBuffer(base64);
    return crypto.subtle.importKey(
        'pkcs8', pkcs8,
        { name: 'ECDH', namedCurve: ECDH_CURVE },
        true,
        ['deriveKey', 'deriveBits']
    );
}

// ─── ECDSA (P-256) Signatures ───

/**
 * Generate an ECDSA P-256 key pair for signing pre-keys.
 * NOTE: Web Crypto cannot use ECDH keys for ECDSA signing, so we maintain
 * a separate signing key pair alongside the ECDH identity key.
 * @returns {Promise<CryptoKeyPair>}
 */
export async function generateECDSAKeyPair() {
    return crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify']
    );
}

/**
 * Export ECDSA public key to base64 (SPKI format).
 * @param {CryptoKey} publicKey
 * @returns {Promise<string>}
 */
export async function exportECDSAPublicKey(publicKey) {
    const spki = await crypto.subtle.exportKey('spki', publicKey);
    return bufferToBase64(spki);
}

/**
 * Import ECDSA public key from base64 (SPKI format).
 * @param {string} base64
 * @returns {Promise<CryptoKey>}
 */
export async function importECDSAPublicKey(base64) {
    const spki = base64ToBuffer(base64);
    return crypto.subtle.importKey(
        'spki', spki,
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['verify']
    );
}

/**
 * Export ECDSA private key to base64 (PKCS8 format).
 * @param {CryptoKey} privateKey
 * @returns {Promise<string>}
 */
export async function exportECDSAPrivateKey(privateKey) {
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', privateKey);
    return bufferToBase64(pkcs8);
}

/**
 * Import ECDSA private key from base64 (PKCS8 format).
 * @param {string} base64
 * @returns {Promise<CryptoKey>}
 */
export async function importECDSAPrivateKey(base64) {
    const pkcs8 = base64ToBuffer(base64);
    return crypto.subtle.importKey(
        'pkcs8', pkcs8,
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign']
    );
}

/**
 * Derive a shared secret (256 bits) from ECDH private + public key.
 * @param {CryptoKey} privateKey
 * @param {CryptoKey} publicKey
 * @returns {Promise<ArrayBuffer>}
 */
export async function deriveSharedSecret(privateKey, publicKey) {
    return crypto.subtle.deriveBits(
        { name: 'ECDH', public: publicKey },
        privateKey,
        256
    );
}

/**
 * Derive an AES-256-GCM session key from an ECDH shared secret + salt.
 * Uses PBKDF2 with 100k iterations.
 * @param {ArrayBuffer} sharedSecret — 32 bytes from ECDH
 * @param {string} [salt] — optional context salt (default: 'vybe-e2ee-v1')
 * @returns {Promise<CryptoKey>}
 */
export async function deriveSessionKey(sharedSecret, salt) {
    const pbkdf2Key = await crypto.subtle.importKey(
        'raw', sharedSecret,
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );

    const saltBytes = new TextEncoder().encode(salt || 'vybe-e2ee-v1');

    return crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations: 100000,
            hash: 'SHA-256'
        },
        pbkdf2Key,
        { name: AES_ALG, length: AES_LEN },
        false,
        ['encrypt', 'decrypt']
    );
}

/**
 * Full convenience: derive conversation AES key from user's ECDH private key
 * and the peer's ECDH public key, scoped to a conversation salt.
 * @param {CryptoKey} myPrivateKey
 * @param {CryptoKey} peerPublicKey
 * @param {string} conversationId — used as salt for key derivation
 * @returns {Promise<CryptoKey>}
 */
export async function deriveConversationKey(myPrivateKey, peerPublicKey, conversationId) {
    const shared = await deriveSharedSecret(myPrivateKey, peerPublicKey);
    return deriveSessionKey(shared, 'vybe-conv-' + conversationId);
}

// ─── File Key Wrapping ───

/**
 * Generate a random AES-256 key for file encryption.
 * @returns {Promise<CryptoKey>}
 */
export async function generateFileKey() {
    return generateAESKey();
}

/**
 * Wrap (encrypt) a file key with a session key.
 * @param {CryptoKey} wrappingKey — the conversation session key
 * @param {CryptoKey} fileKey — the key to wrap
 * @returns {Promise<{wrappedKey: Uint8Array, iv: Uint8Array}>}
 */
export async function wrapKey(wrappingKey, fileKey) {
    const raw = await crypto.subtle.exportKey('raw', fileKey);
    const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
    const encrypted = await crypto.subtle.encrypt(
        { name: AES_ALG, iv },
        wrappingKey,
        raw
    );
    return { wrappedKey: new Uint8Array(encrypted), iv };
}

/**
 * Unwrap (decrypt) a file key using a session key.
 * @param {CryptoKey} wrappingKey
 * @param {Uint8Array} wrappedKey
 * @param {Uint8Array} iv
 * @returns {Promise<CryptoKey>}
 */
export async function unwrapKey(wrappingKey, wrappedKey, iv) {
    const raw = await crypto.subtle.decrypt(
        { name: AES_ALG, iv },
        wrappingKey,
        wrappedKey
    );
    return crypto.subtle.importKey(
        'raw', raw,
        { name: AES_ALG, length: AES_LEN },
        true,
        ['encrypt', 'decrypt']
    );
}

// ─── Encrypt a file as blob ───

/**
 * Encrypt file bytes with a file key.
 * Returns the encrypted blob with IV prepended (first 12 bytes).
 * @param {CryptoKey} fileKey
 * @param {ArrayBuffer} fileData
 * @returns {Promise<Blob>} — encrypted blob (IV || ciphertext)
 */
export async function encryptFileData(fileKey, fileData) {
    const { ciphertext, iv } = await aesEncrypt(fileKey, new Uint8Array(fileData));
    const combined = new Uint8Array(IV_LEN + ciphertext.length);
    combined.set(iv, 0);
    combined.set(ciphertext, IV_LEN);
    return new Blob([combined]);
}

/**
 * Decrypt file bytes with a file key.
 * Expects IV as the first 12 bytes of the blob.
 * @param {CryptoKey} fileKey
 * @param {ArrayBuffer} encryptedData
 * @returns {Promise<Uint8Array>} — decrypted file bytes
 */
export async function decryptFileData(fileKey, encryptedData) {
    const data = new Uint8Array(encryptedData);
    const iv = data.slice(0, IV_LEN);
    const ciphertext = data.slice(IV_LEN);
    return aesDecryptBytes(fileKey, ciphertext, iv);
}

// ─── HKDF (HMAC-based Key Derivation Function) ───

/**
 * Derive key material using HKDF (RFC 5869) via Web Crypto API.
 * Uses HMAC-SHA256 as the underlying PRF.
 *
 * @param {BufferSource} ikm - Input key material
 * @param {BufferSource} salt - Salt (can be empty)
 * @param {BufferSource} info - Context info
 * @param {number} length - Desired output length in bytes
 * @returns {Promise<ArrayBuffer>}
 */
export async function hkdf(ikm, salt, info, length) {
    // HKDF-Extract
    const extractKey = await crypto.subtle.importKey(
        'raw', salt,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const prk = await crypto.subtle.sign('HMAC', extractKey, ikm);

    // HKDF-Expand
    const infoBytes = new Uint8Array(info);
    const result = new Uint8Array(length);
    let previous = new Uint8Array(0);
    const iterations = Math.ceil(length / 32); // SHA-256 produces 32 bytes

    for (let i = 1; i <= iterations; i++) {
        const expandKey = await crypto.subtle.importKey(
            'raw', prk,
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const data = new Uint8Array(previous.length + infoBytes.length + 1);
        data.set(previous, 0);
        data.set(infoBytes, previous.length);
        data[data.length - 1] = i;
        previous = new Uint8Array(await crypto.subtle.sign('HMAC', expandKey, data));
        result.set(previous.subarray(0, Math.min(32, length - (i - 1) * 32)), (i - 1) * 32);
    }

    return result.buffer;
}

// ─── HMAC-SHA256 ───

/**
 * Compute HMAC-SHA256.
 * @param {BufferSource} key
 * @param {BufferSource} data
 * @returns {Promise<ArrayBuffer>}
 */
export async function hmacSha256(key, data) {
    const hmacKey = await crypto.subtle.importKey(
        'raw', key,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    return crypto.subtle.sign('HMAC', hmacKey, data);
}

// ─── Utilities ───

/**
 * Convert an ArrayBuffer to a base64 string.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    bytes.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary);
}

/**
 * Convert a base64 string to an ArrayBuffer.
 * @param {string} base64
 * @returns {ArrayBuffer}
 */
export function base64ToBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

/**
 * Convert a Uint8Array to base64 (convenience).
 * @param {Uint8Array} uint8
 * @returns {string}
 */
export function uint8ToBase64(uint8) {
    let binary = '';
    uint8.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary);
}

/**
 * Convert base64 to Uint8Array.
 * @param {string} base64
 * @returns {Uint8Array}
 */
export function base64ToUint8(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}
