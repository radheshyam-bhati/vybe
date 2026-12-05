/**
 * Geo-routing Service (Frontend)
 * Client-side optimal media node selection for multi-region LiveKit deployment
 */

import { apiGet } from './api.js';

/**
 * Get optimal media node for a call with another user
 * @param {string} peerCountry - ISO country code of the peer
 * @returns {Promise<MediaNode>} Optimal media node
 */
export async function getOptimalNode(peerCountry) {
  try {
    const res = await apiGet(`/api/media-nodes/optimal?peerCountry=${encodeURIComponent(peerCountry)}`);
    if (res?.success && res.data) {
      return res.data;
    }
    throw new Error(res?.message || 'Failed to get optimal node');
  } catch (err) {
    console.warn('[GeoRouting] Failed to get optimal node, using fallback:', err);
    return getFallbackNode();
  }
}

/**
 * Get optimal media node for a group call
 * @param {string[]} participantCountries - Array of ISO country codes
 * @returns {Promise<MediaNode>} Optimal media node
 */
export async function getOptimalNodeForGroup(participantCountries) {
  try {
    const res = await apiGet('/api/media-nodes/optimal-group', {
      method: 'POST',
      body: JSON.stringify({ countries: participantCountries }),
    });
    if (res?.success && res.data) {
      return res.data;
    }
    throw new Error(res?.message || 'Failed to get optimal node');
  } catch (err) {
    console.warn('[GeoRouting] Failed to get optimal node for group, using fallback:', err);
    return getFallbackNode();
  }
}

/**
 * List all available media nodes
 * @returns {Promise<MediaNode[]>} List of media nodes
 */
export async function listMediaNodes() {
  try {
    const res = await apiGet('/api/media-nodes');
    if (res?.success && res.data) {
      return res.data;
    }
    throw new Error(res?.message || 'Failed to list media nodes');
  } catch (err) {
    console.warn('[GeoRouting] Failed to list media nodes:', err);
    return [];
  }
}

/**
 * Fallback node when backend is unreachable
 */
function getFallbackNode() {
  return {
    region: 'us-east',
    httpsUrl: 'https://vybe.fly.dev',
    wssUrl: 'wss://vybe.fly.dev',
    regionCode: 'us-east-1',
  };
}

/**
 * Get user's country code from browser locale or IP geolocation
 * @returns {Promise<string>} ISO country code
 */
export async function getUserCountryCode() {
  // Try to get from browser locale
  const locale = navigator.language || navigator.userLanguage;
  const localeCountry = locale.split('-')[1];
  if (localeCountry && localeCountry.length === 2) {
    return localeCountry.toUpperCase();
  }

  // Fallback: try IP geolocation API
  try {
    const res = await fetch('https://ipapi.co/json/');
    const data = await res.json();
    if (data.country_code) {
      return data.country_code.toUpperCase();
    }
  } catch (err) {
    console.warn('[GeoRouting] IP geolocation failed:', err);
  }

  // Ultimate fallback
  return 'US';
}

/**
 * Media node representation
 * @typedef {Object} MediaNode
 * @property {string} region - Human-readable region name
 * @property {string} httpsUrl - HTTPS URL for API
 * @property {string} wssUrl - WebSocket URL for LiveKit
 * @property {string} regionCode - AWS-style region code
 */

export default {
  getOptimalNode,
  getOptimalNodeForGroup,
  listMediaNodes,
  getUserCountryCode,
};