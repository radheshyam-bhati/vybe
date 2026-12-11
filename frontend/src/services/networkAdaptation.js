/**
 * Pure adaptive media & network profile helpers (2G / 3G -> 1080p / 2K / 4K).
 * Kept free of browser/Vite-only globals so both WebRTC runtime and Node tests share it.
 */

export const LAYER_LIMITS = [
  { maxBitrate: 120_000, maxFramerate: 15, scaleResolutionDownBy: 12 },   // 0: 180p (2G)
  { maxBitrate: 350_000, maxFramerate: 20, scaleResolutionDownBy: 6 },    // 1: 360p (3G)
  { maxBitrate: 1_200_000, maxFramerate: 30, scaleResolutionDownBy: 3 },  // 2: 720p (HD-ready)
  { maxBitrate: 2_800_000, maxFramerate: 30, scaleResolutionDownBy: 2 },  // 3: 1080p (Full HD)
  { maxBitrate: 5_000_000, maxFramerate: 30, scaleResolutionDownBy: 1.5 },// 4: 1440p (2K)
  { maxBitrate: 8_000_000, maxFramerate: 30, scaleResolutionDownBy: 1 },  // 5: 2160p (4K)
];

/**
 * Detect initial browser network hint (2G / 3G / 4G) so calls never flood
 * low-bandwidth links before WebRTC BWE warms up.
 */
export function getNetworkProfileHint(nav = typeof navigator !== 'undefined' ? navigator : null) {
  const conn = nav ? nav.connection || nav.mozConnection || nav.webkitConnection : null;
  const eff = conn?.effectiveType;
  const downlinkMbps = typeof conn?.downlink === 'number' ? conn.downlink : null;

  if (eff === 'slow-2g' || eff === '2g' || (downlinkMbps !== null && downlinkMbps < 0.25)) {
    return { tier: '2g', initialLayer: 0, maxCaptureHeight: 360, maxFps: 15, audioBitrate: 16_000 };
  }
  if (eff === '3g' || (downlinkMbps !== null && downlinkMbps < 1.2)) {
    return { tier: '3g', initialLayer: 1, maxCaptureHeight: 720, maxFps: 24, audioBitrate: 24_000 };
  }
  return { tier: '4g', initialLayer: 3, maxCaptureHeight: 2160, maxFps: 30, audioBitrate: 32_000 };
}

/**
 * Calculate target video quality tier based on available bandwidth (bps).
 * 0 = 180p (2G), 1 = 360p (3G), 2 = 720p (4G-low), 3 = 1080p (HD), 4 = 1440p (2K), 5 = 2160p (4K).
 */
export function calculateTargetLayer(availableBitrateBps, nav) {
  if (!availableBitrateBps || availableBitrateBps <= 0) {
    return getNetworkProfileHint(nav).initialLayer;
  }
  const kbps = availableBitrateBps / 1000;
  if (kbps < 180) return 0;       // 2G: 180p @ 120kbps
  if (kbps < 500) return 1;       // 3G: 360p @ 350kbps
  if (kbps < 1500) return 2;      // 4G-low: 720p @ 1.2Mbps
  if (kbps < 3500) return 3;      // HD: 1080p @ 2.8Mbps
  if (kbps < 6500) return 4;      // 2K: 1440p @ 5.0Mbps
  return 5;                       // 4K: 2160p @ 8.0Mbps
}

/**
 * Compute adaptive Opus audio bitrate (bps) for unbroken voice on 2G/3G -> 4G.
 */
export function computeAdaptiveAudioBitrate(availableBitrateBps, packetLoss = 0) {
  const kbps = availableBitrateBps > 0 ? availableBitrateBps / 1000 : 1000;
  if (kbps < 180 || packetLoss > 0.05) return 16_000;
  if (kbps < 500) return 24_000;
  return 32_000;
}
