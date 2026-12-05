import { API_BASE } from '../config/config.js';
import { BIP39_WORDS } from '../vendor/bip39-wordlist.js';

class CryptoService {
    constructor() {
        this.identityKeyPair = null;
        this.myUserId = null;
        this.sessionCache = null;
        this.sessionCacheDirty = null;
        this.e2eeModule = null;
        this.e2eeInitialized = false;
        this.e2eeInitStarted = false;
        this.fileDecryptCache = new Map();
    }

    getCache() {
        if (!this.sessionCache) this.sessionCache = new Map();
        return this.sessionCache;
    }

    getDirtySet() {
        if (!this.sessionCacheDirty) this.sessionCacheDirty = new Set();
        return this.sessionCacheDirty;
    }

    async initE2EE(userId) {
        if (this.e2eeInitStarted) return;
        this.e2eeInitStarted = true;
        try {
            const mod = await import('../e2ee.js');
            this.e2eeModule = mod;
            await mod.initE2EE(userId);
            this.e2eeInitialized = true;
            this.e2eeModule = mod;
        } catch (e) {
            console.warn('E2EE init failed (non-fatal):', e);
        }
    }

    async encryptLocalMessage(conversationId, peerUserId, plaintext) {
        if (!this.e2eeInitialized || !this.e2eeModule || !conversationId) return null;
        try {
            return await this.e2eeModule.encryptMessage(conversationId, peerUserId, plaintext);
        } catch (e) {
            console.warn('Encryption failed:', e);
            return null;
        }
    }

    async decryptMessage(conversationId, peerUserId, ciphertext, iv, messageNum, ratchetKeyB64, usedOpkKeyId) {
        if (!this.e2eeModule || !conversationId) return null;
        return this.e2eeModule.decryptMessage(conversationId, peerUserId, ciphertext, iv, messageNum, ratchetKeyB64, usedOpkKeyId);
    }

    async encryptFile(conversationId, peerUserId, file) {
        if (!this.e2eeModule) return null;
        return this.e2eeModule.encryptFile(conversationId, peerUserId, file);
    }

    async decryptFile(conversationId, peerUserId, encryptedData, wrappedKey, fileIv) {
        if (!this.e2eeModule) return null;
        return this.e2eeModule.decryptFile(conversationId, peerUserId, encryptedData, wrappedKey, fileIv);
    }

    async fetchTurnConfig() {
        try {
            const res = await fetch('/api/turn/config');
            const data = await res.json();
            if (data && data.iceServers && data.iceServers.length > 0) {
                window.VYBE_CONFIG = window.VYBE_CONFIG || {};
                window.VYBE_CONFIG.turnServers = data.iceServers
                    .filter(s => s.urls && s.urls.some(u => u.startsWith('turn:') || u.startsWith('turns:')))
                    .map(s => ({
                        urls: s.urls,
                        username: s.username || undefined,
                        credential: s.credential || undefined
                    }));
            }
        } catch (e) {
            console.warn('[TURN] Failed to fetch TURN config:', e);
        }
    }

    async getDecryptedFileUrl(conversationId, peerUserId, fileId, fileName, mimeType, wrappedKey, fileIv) {
        const cacheKey = fileId + '-' + (wrappedKey || 'none');
        if (this.fileDecryptCache.has(cacheKey)) {
            return this.fileDecryptCache.get(cacheKey);
        }

        try {
            const resp = await fetch('/api/attachments/' + fileId);
            if (!resp.ok) throw new Error('Download failed');
            const encryptedData = await resp.arrayBuffer();

            let decrypted;
            if (this.e2eeModule && wrappedKey && fileIv) {
                decrypted = await this.decryptFile(conversationId, peerUserId, encryptedData, wrappedKey, fileIv);
                if (!decrypted) throw new Error('Decryption failed');
            } else {
                decrypted = new Uint8Array(encryptedData);
            }

            const blob = new Blob([decrypted], { type: mimeType || 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            this.fileDecryptCache.set(cacheKey, url);
            return url;
        } catch (e) {
            console.warn('File decryption failed:', e);
            return null;
        }
    }

    clearE2EE() {
        this.identityKeyPair = null;
        this.myUserId = null;
        if (this.sessionCache) this.sessionCache.clear();
        if (this.sessionCacheDirty) this.sessionCacheDirty.clear();
        this.e2eeInitialized = false;
        this.e2eeInitStarted = false;
        this.fileDecryptCache.clear();
    }

    /* ───── Key Recovery (BIP39) ───── */

    generateRecoveryPhrase() {
        const entropy = new Uint8Array(32);
        crypto.getRandomValues(entropy);
        const hash = Array.from(new Uint8Array(crypto.subtle ? this._sha256Sync(entropy) : entropy));
        const bits = [];
        for (const b of entropy) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
        for (let i = 0; i < 8; i++) bits.push((hash[i] >> (7 - i)) & 1);
        const words = [];
        for (let i = 0; i < bits.length; i += 11) {
            let idx = 0;
            for (let j = 0; j < 11 && i + j < bits.length; j++) idx = (idx << 1) | bits[i + j];
            words.push(BIP39_WORDS[idx]);
        }
        return words.join(' ');
    }

    _sha256Sync(data) {
        const hash = crypto.subtle.digestSync ? crypto.subtle.digestSync('SHA-256', data)
            : (() => { throw new Error('SHA-256 sync not available; use async'); })();
        return new Uint8Array(hash);
    }

    async recoveryPhraseToSeed(phrase, passphrase = '') {
        const words = phrase.toLowerCase().trim().split(/\s+/);
        const encoder = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode('mnemonic' + passphrase), 'PBKDF2', false, ['deriveBits']);
        return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode('mnemonic' + passphrase), iterations: 2048, hash: 'SHA-256' }, keyMaterial, 512);
    }

    async derive256BitsFromSeed(seed, purpose) {
        const encoder = new TextEncoder();
        const key = await crypto.subtle.importKey('raw', new Uint8Array(seed.slice(0, 32)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const bits = await crypto.subtle.sign('HMAC', key, encoder.encode('key-recovery/' + purpose));
        return new Uint8Array(bits);
    }

    async seedToKeyPair(seed, purpose) {
        const raw = await this.derive256BitsFromSeed(seed, purpose);
        return crypto.subtle.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
    }

    async restoreKeysFromPhrase(phrase) {
        const seed = await this.recoveryPhraseToSeed(phrase);
        const identityKey = await this.seedToKeyPair(seed, 'identity');
        const signedPreKey = await this.seedToKeyPair(seed, 'signed-pre-key');
        const preKey = await this.seedToKeyPair(seed, 'pre-key-0');
        const bundle = { identityKey, signedPreKey, preKey };
        await this._storeKeyBundle(bundle);
        return bundle;
    }

    async _storeKeyBundle(bundle) {
        const db = await this._db();
        const tx = db.transaction(['identityKey', 'signedPreKey', 'preKeys', 'sessions'], 'readwrite');
        tx.objectStore('identityKey').clear();
        tx.objectStore('identityKey').put({ id: 'default', keyData: await crypto.subtle.exportKey('jwk', bundle.identityKey) });
        tx.objectStore('signedPreKey').clear();
        tx.objectStore('signedPreKey').put({ id: 'default', keyData: await crypto.subtle.exportKey('jwk', bundle.signedPreKey) });
        tx.objectStore('preKeys').clear();
        tx.objectStore('preKeys').put({ id: 0, keyData: await crypto.subtle.exportKey('jwk', bundle.preKey) });
        tx.objectStore('sessions').clear();
    }

    async _db() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open('vybe_keys', 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('identityKey')) db.createObjectStore('identityKey', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('signedPreKey')) db.createObjectStore('signedPreKey', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('preKeys')) db.createObjectStore('preKeys', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    /* ───── Key Store Encryption ───── */

    async _pbkdf2Key(passphrase, salt, iterations = 100000) {
        const encoder = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: encoder.encode(salt), iterations, hash: 'SHA-256' },
            keyMaterial,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    async encryptKeyStoreData(plaintext, passphrase) {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const key = await this._pbkdf2Key(passphrase, salt);
        const nonce = crypto.getRandomValues(new Uint8Array(12));
        const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(plaintext)));
        return { ciphertext: Array.from(ciphertext), nonce: Array.from(nonce), salt: Array.from(salt) };
    }

    async decryptKeyStoreData(encrypted, passphrase) {
        const key = await this._pbkdf2Key(passphrase, new Uint8Array(encrypted.salt));
        const plain = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: new Uint8Array(encrypted.nonce) },
            key,
            new Uint8Array(encrypted.ciphertext)
        );
        return new TextDecoder().decode(plain);
    }
}

export const cryptoService = new CryptoService();
export default cryptoService;
