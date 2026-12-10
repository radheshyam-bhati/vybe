import { useEffect, useState } from 'react';

/**
 * Classify a video stream's natural aspect ratio from its MediaStream/HTMLVideoElement dimensions.
 * @param {number} width
 * @param {number} height
 * @returns {{ aspectRatio: number, orientation: 'landscape'|'portrait'|'square' }}
 */
export function classifyVideoDimensions(width, height) {
  if (!width || !height || width <= 0 || height <= 0) {
    return { aspectRatio: 16 / 9, orientation: 'landscape' };
  }
  const aspectRatio = width / height;
  if (Math.abs(aspectRatio - 1) <= 0.12) {
    return { aspectRatio, orientation: 'square' };
  }
  return {
    aspectRatio,
    orientation: aspectRatio > 1 ? 'landscape' : 'portrait',
  };
}

/**
 * Compute optimal grid columns, rows, and per-tile dimensions for a given
 * stage size, participant count, and array of participant aspect ratios.
 */
export function computeOptimalGrid({
  width,
  height,
  count,
  aspectRatios = [],
  gap = 12,
}) {
  const safeCount = Math.max(1, count || 1);
  const safeW = Math.max(240, width || 0);
  const safeH = Math.max(180, height || 0);

  if (safeCount === 1) {
    return {
      cols: 1,
      rows: 1,
      tileWidth: safeW,
      tileHeight: safeH,
      gap,
    };
  }

  if (safeCount === 2) {
    const sideBySide = safeW >= safeH * 0.9;
    const cols = sideBySide ? 2 : 1;
    const rows = sideBySide ? 1 : 2;
    return {
      cols,
      rows,
      tileWidth: Math.floor((safeW - gap * (cols - 1)) / cols),
      tileHeight: Math.floor((safeH - gap * (rows - 1)) / rows),
      gap,
    };
  }

  const validArs = aspectRatios.filter((a) => Number.isFinite(a) && a > 0);
  const avgAr =
    validArs.length > 0
      ? Math.min(16 / 9, Math.max(0.75, validArs.reduce((s, a) => s + a, 0) / validArs.length))
      : 16 / 9;

  let best = { cols: 1, rows: safeCount, area: -1, tileWidth: safeW, tileHeight: safeH };

  for (let cols = 1; cols <= safeCount; cols++) {
    const rows = Math.ceil(safeCount / cols);
    const cellW = (safeW - gap * (cols - 1)) / cols;
    const cellH = (safeH - gap * (rows - 1)) / rows;
    if (cellW <= 0 || cellH <= 0) continue;

    const fitW = Math.min(cellW, cellH * avgAr);
    const fitH = fitW / avgAr;
    const area = fitW * fitH;

    if (area > best.area) {
      best = {
        cols,
        rows,
        area,
        tileWidth: Math.floor(cellW),
        tileHeight: Math.floor(cellH),
        gap,
      };
    }
  }

  return best;
}

/**
 * Observe an element's content box via ResizeObserver so the video grid
 * recalculates smoothly on window resize, orientation change, or sidebar toggle.
 */
export function useStageSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref?.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.width - rect.width) < 2 && Math.abs(prev.height - rect.height) < 2
          ? prev
          : { width: Math.floor(rect.width), height: Math.floor(rect.height) }
      );
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return size;
}
