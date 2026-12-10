import { apiGet, apiPost, apiDelete } from './api.js';
import { getDeviceUuid } from '../config.js';

function b64urlToBuffer(b64) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bufferToB64url(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Serializes a PublicKeyCredential to the JSON shape webauthn4j parses.
// Uses the native toJSON() when available (all modern browsers) with a
// manual fallback for Safari < 18.4 which lacks it.
function credentialToJSON(cred) {
  if (typeof cred.toJSON === 'function') return cred.toJSON();
  const r = cred.response;
  const out = {
    id: cred.id,
    rawId: bufferToB64url(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults?.() || {},
    response: {}
  };
  if (r.clientDataJSON) out.response.clientDataJSON = bufferToB64url(r.clientDataJSON);
  if (r.attestationObject) out.response.attestationObject = bufferToB64url(r.attestationObject);
  if (r.authenticatorData) out.response.authenticatorData = bufferToB64url(r.authenticatorData);
  if (r.signature) out.response.signature = bufferToB64url(r.signature);
  if (r.userHandle) out.response.userHandle = bufferToB64url(r.userHandle);
  if (typeof r.getTransports === 'function') out.response.transports = r.getTransports();
  return out;
}

function prepareCreateOptions(publicKey) {
  const options = { ...publicKey, challenge: b64urlToBuffer(publicKey.challenge) };
  if (publicKey.user?.id) {
    options.user = { ...publicKey.user, id: b64urlToBuffer(publicKey.user.id) };
  }
  if (Array.isArray(publicKey.excludeCredentials)) {
    options.excludeCredentials = publicKey.excludeCredentials.map((c) => ({
      ...c,
      id: b64urlToBuffer(c.id)
    }));
  }
  return options;
}

function prepareGetOptions(publicKey) {
  const options = { ...publicKey, challenge: b64urlToBuffer(publicKey.challenge) };
  if (Array.isArray(publicKey.allowCredentials)) {
    options.allowCredentials = publicKey.allowCredentials.map((c) => ({
      ...c,
      id: b64urlToBuffer(c.id)
    }));
  }
  return options;
}

export function isPasskeySupported() {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential;
}

export const passkeyService = {
  async registerPasskey() {
    const { publicKey, challengeId } = await apiGet('/api/webauthn/register/begin');
    const credential = await navigator.credentials.create({
      publicKey: prepareCreateOptions(publicKey)
    });
    return apiPost('/api/webauthn/register/complete', {
      challengeId,
      credential: credentialToJSON(credential)
    });
  },

  async loginWithPasskey() {
    const { publicKey, challengeId } = await apiGet('/api/webauthn/login/begin');
    const assertion = await navigator.credentials.get({
      publicKey: prepareGetOptions(publicKey)
    });
    return apiPost('/api/webauthn/login/complete', {
      challengeId,
      credential: credentialToJSON(assertion),
      deviceUuid: getDeviceUuid()
    });
  },

  listPasskeys: () => apiGet('/api/webauthn/credentials'),
  deletePasskey: (id) => apiDelete(`/api/webauthn/credentials/${id}`)
};

export default passkeyService;
