import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyVideoDimensions,
  computeOptimalGrid,
} from '../src/components/calls/ResponsiveLayoutManager.js';

test('classifyVideoDimensions detects landscape, portrait, and square streams', () => {
  assert.equal(classifyVideoDimensions(1920, 1080).orientation, 'landscape');
  assert.equal(classifyVideoDimensions(1280, 720).orientation, 'landscape');
  assert.equal(classifyVideoDimensions(720, 1280).orientation, 'portrait');
  assert.equal(classifyVideoDimensions(1080, 1080).orientation, 'square');
});

test('1 participant uses full available stage dimensions', () => {
  const layout = computeOptimalGrid({ width: 1200, height: 700, count: 1 });
  assert.equal(layout.cols, 1);
  assert.equal(layout.rows, 1);
  assert.equal(layout.tileWidth, 1200);
  assert.equal(layout.tileHeight, 700);
});

test('2 participants use side-by-side on desktop and stacked on mobile portrait', () => {
  const desktop = computeOptimalGrid({ width: 1200, height: 700, count: 2 });
  assert.equal(desktop.cols, 2);
  assert.equal(desktop.rows, 1);

  const mobilePortrait = computeOptimalGrid({ width: 390, height: 760, count: 2 });
  assert.equal(mobilePortrait.cols, 1);
  assert.equal(mobilePortrait.rows, 2);
});

test('4 participants produce a 2x2 grid on desktop', () => {
  const grid = computeOptimalGrid({ width: 1280, height: 720, count: 4 });
  assert.equal(grid.cols, 2);
  assert.equal(grid.rows, 2);
});

test('6 participants produce a 3x2 grid on wide desktop', () => {
  const grid = computeOptimalGrid({ width: 1440, height: 800, count: 6 });
  assert.equal(grid.cols, 3);
  assert.equal(grid.rows, 2);
});
