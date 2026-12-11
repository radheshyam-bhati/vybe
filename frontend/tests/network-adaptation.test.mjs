import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTargetLayer,
  getNetworkProfileHint,
  computeAdaptiveAudioBitrate,
} from '../src/services/networkAdaptation.js';

test('calculateTargetLayer scales smoothly from 2G (180p) through 3G, 720p, 1080p, 2K, and 4K', () => {
  assert.equal(calculateTargetLayer(100_000), 0);   // 2G (<180 kbps): 180p
  assert.equal(calculateTargetLayer(300_000), 1);   // 3G (180-500 kbps): 360p
  assert.equal(calculateTargetLayer(1_000_000), 2); // 4G-low (500-1500 kbps): 720p
  assert.equal(calculateTargetLayer(2_500_000), 3); // HD (1.5-3.5 Mbps): 1080p
  assert.equal(calculateTargetLayer(5_000_000), 4); // 2K (3.5-6.5 Mbps): 1440p
  assert.equal(calculateTargetLayer(8_000_000), 5); // 4K (>6.5 Mbps): 2160p
});

test('getNetworkProfileHint detects 2G, 3G, and 4G defaults safely', () => {
  const twoG = getNetworkProfileHint({ connection: { effectiveType: '2g', downlink: 0.1 } });
  assert.equal(twoG.tier, '2g');
  assert.equal(twoG.initialLayer, 0);
  assert.equal(twoG.audioBitrate, 16_000);

  const threeG = getNetworkProfileHint({ connection: { effectiveType: '3g', downlink: 0.6 } });
  assert.equal(threeG.tier, '3g');
  assert.equal(threeG.initialLayer, 1);

  const fourG = getNetworkProfileHint({ connection: { effectiveType: '4g', downlink: 10 } });
  assert.equal(fourG.tier, '4g');
  assert.equal(fourG.maxCaptureHeight, 2160);
});

test('computeAdaptiveAudioBitrate scales Opus speech bitrate without dropping audio', () => {
  assert.equal(computeAdaptiveAudioBitrate(100_000, 0), 16_000);
  assert.equal(computeAdaptiveAudioBitrate(300_000, 0.08), 16_000);
  assert.equal(computeAdaptiveAudioBitrate(300_000, 0.01), 24_000);
  assert.equal(computeAdaptiveAudioBitrate(2_000_000, 0), 32_000);
});
