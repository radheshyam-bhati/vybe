/**
 * Enhanced Screen Sharing Service
 * Supports region/window/tab sharing, viewer quality controls, and annotations
 */
import { LocalVideoTrack } from 'livekit-client';

// Screen share mode types
export const ScreenShareMode = {
  FULL: 'full',           // Entire screen
  WINDOW: 'window',       // Specific window
  TAB: 'tab',             // Browser tab
  REGION: 'region',       // Custom region
};

// Default constraints for each mode
const MODE_CONSTRAINTS = {
  [ScreenShareMode.FULL]: {
    video: {
      cursor: 'motion',
      displaySurface: 'monitor',
      frameRate: { ideal: 15, max: 30 },
    },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: true,
    },
  },
  [ScreenShareMode.WINDOW]: {
    video: {
      cursor: 'motion',
      displaySurface: 'window',
      frameRate: { ideal: 15, max: 30 },
    },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: true,
    },
  },
  [ScreenShareMode.TAB]: {
    video: {
      cursor: 'motion',
      displaySurface: 'browser',
      frameRate: { ideal: 15, max: 30 },
    },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: true,
    },
  },
  [ScreenShareMode.REGION]: {
    video: {
      cursor: 'motion',
      displaySurface: 'monitor',
      frameRate: { ideal: 10, max: 15 },
    },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: true,
    },
  },
};

/**
 * Start screen share with specified mode
 * @param {Object} options
 * @param {string} options.mode - One of ScreenShareMode values
 * @param {Object} options.region - { x, y, width, height } for region mode
 * @param {number} options.maxFps - Maximum frames per second
 * @param {boolean} options.downscaleForViewers - Enable simulcast for viewers
 * @returns {Promise<MediaStream>} The screen share stream
 */
export function isScreenShareSupported() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );
}

export async function startScreenShare(options = {}) {
  if (!isScreenShareSupported()) {
    throw new Error(
      'Screen sharing is not supported on this device or browser. Use a desktop browser over HTTPS.'
    );
  }

  const {
    mode = ScreenShareMode.FULL,
    region = null,
    maxFps = 15,
    downscaleForViewers = true,
  } = options;

  // Get base constraints for mode
  let constraints = { ...MODE_CONSTRAINTS[mode] };

  // Apply region constraints if specified
  if (region && mode === ScreenShareMode.REGION) {
    constraints.video = {
      ...constraints.video,
      width: { ideal: region.width, max: region.width },
      height: { ideal: region.height, max: region.height },
    };
  }

  // Apply maxFps
  constraints.video.frameRate = { ideal: maxFps, max: maxFps };

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia(constraints);
    return stream;
  } catch (error) {
    if (error.name === 'NotAllowedError') {
      throw new Error('Screen share permission denied');
    }
    if (error.name === 'NotFoundError') {
      throw new Error('No display media available');
    }
    throw error;
  }
}

/**
 * Create a screen video track with optimized settings for LiveKit
 * @param {MediaStreamTrack} videoTrack - The video track from getDisplayMedia
 * @param {Object} options
 * @returns {LocalVideoTrack} LiveKit local video track
 */
export function createScreenVideoTrack(videoTrack, options = {}) {
  return new LocalVideoTrack(videoTrack, undefined, false);
}

/**
 * Region selector overlay for custom region sharing
 * Returns a promise that resolves with { x, y, width, height }
 */
export function selectScreenRegion() {
  return new Promise((resolve, reject) => {
    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center';
    overlay.innerHTML = `
      <div class="relative w-full h-full max-w-4xl max-h-[80vh] bg-zinc-900 rounded-xl overflow-hidden border border-white/10">
        <div class="absolute top-4 left-4 right-4 flex justify-between items-center z-10">
          <div class="bg-black/80 backdrop-blur rounded-lg px-4 py-2 text-white text-sm">
            Drag to select region · Press Enter to confirm · Escape to cancel
          </div>
          <button id="cancel-region" class="p-2 text-white/70 hover:text-white">✕</button>
        </div>
        <canvas id="region-canvas" class="w-full h-full cursor-crosshair"></canvas>
        <div id="selection-box" class="absolute border-2 border-blue-400 bg-blue-400/20 pointer-events-none hidden"></div>
      </div>
    `;
    document.body.appendChild(overlay);

    const canvas = overlay.querySelector('#region-canvas');
    const selectionBox = overlay.querySelector('#selection-box');
    const cancelBtn = overlay.querySelector('#cancel-region');

    let isSelecting = false;
    let startX = 0, startY = 0;

    const handleMouseDown = (e) => {
      isSelecting = true;
      startX = e.clientX;
      startY = e.clientY;
      selectionBox.classList.remove('hidden');
      selectionBox.style.left = `${startX}px`;
      selectionBox.style.top = `${startY}px`;
      selectionBox.style.width = '0';
      selectionBox.style.height = '0';
    };

    const handleMouseMove = (e) => {
      if (!isSelecting) return;
      const width = e.clientX - startX;
      const height = e.clientY - startY;
      selectionBox.style.width = `${Math.abs(width)}px`;
      selectionBox.style.height = `${Math.abs(height)}px`;
      if (width < 0) selectionBox.style.left = `${e.clientX}px`;
      if (height < 0) selectionBox.style.top = `${e.clientY}px`;
    };

    const handleMouseUp = () => {
      isSelecting = false;
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Enter' && !isSelecting) {
        const rect = selectionBox.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
          cleanup();
          resolve({
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
        }
      }
      if (e.key === 'Escape') {
        cleanup();
        reject(new Error('Region selection cancelled'));
      }
    };

    const cleanup = () => {
      overlay.removeEventListener('mousedown', handleMouseDown);
      overlay.removeEventListener('mousemove', handleMouseMove);
      overlay.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('keydown', handleKeyDown);
      overlay.remove();
    };

    overlay.addEventListener('mousedown', handleMouseDown);
    overlay.addEventListener('mousemove', handleMouseMove);
    overlay.addEventListener('mouseup', handleMouseUp);
    cancelBtn.addEventListener('click', () => {
      cleanup();
      reject(new Error('Region selection cancelled'));
    });
    document.addEventListener('keydown', handleKeyDown);
  });
}

/**
 * Viewer quality control for screen share
 * Allows viewers to choose quality: auto/high/low
 */
export class ScreenShareViewerController {
  constructor(videoElement, track) {
    this.video = videoElement;
    this.track = track;
    this.currentQuality = 'auto'; // 'auto' | 'high' | 'low'
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.setupEventListeners();
  }

  setupEventListeners() {
    // Wheel for zoom/pan
    this.video.addEventListener('wheel', (e) => this.handleWheel(e), { passive: false });
    // Touch for mobile pinch/pan
    this.video.addEventListener('touchstart', (e) => this.handleTouchStart(e), { passive: false });
    this.video.addEventListener('touchmove', (e) => this.handleTouchMove(e), { passive: false });
  }

  handleWheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Zoom
      this.zoom = Math.min(5, Math.max(0.5, this.zoom - e.deltaY * 0.001));
      this.updateTransform();
    } else {
      // Pan
      this.pan.x = Math.max(-500, Math.min(500, this.pan.x - e.deltaX));
      this.pan.y = Math.max(-500, Math.min(500, this.pan.y - e.deltaY));
      this.updateTransform();
    }
  }

  handleTouchStart(e) {
    if (e.touches.length === 2) {
      this.initialDistance = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      this.initialZoom = this.zoom;
    }
  }

  handleTouchMove(e) {
    if (e.touches.length === 2 && this.initialDistance) {
      e.preventDefault();
      const distance = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      this.zoom = Math.min(5, Math.max(0.5, this.initialZoom * (distance / this.initialDistance)));
      this.updateTransform();
    }
  }

  updateTransform() {
    this.video.style.transform = `scale(${this.zoom}) translate(${this.pan.x}px, ${this.pan.y}px)`;
    this.video.style.transformOrigin = 'center center';
  }

  setQuality(quality) {
    this.currentQuality = quality;
    // Switch simulcast layer on the track
    if (this.track?.setSimulcastLayer) {
      const layer = quality === 'high' ? 2 : quality === 'low' ? 0 : null;
      if (layer !== null) {
        this.track.setSimulcastLayer(layer);
      }
    }
    // For 'auto', let adaptiveStream handle it
  }

  resetView() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.updateTransform();
  }

  destroy() {
    this.video.removeEventListener('wheel', this.handleWheel);
    this.video.removeEventListener('touchstart', this.handleTouchStart);
    this.video.removeEventListener('touchmove', this.handleTouchMove);
  }
}

/**
 * Annotation layer for screen share
 * Allows both parties to draw on shared screen
 */
export class ScreenAnnotationLayer {
  constructor(canvas, dataChannel) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dataChannel = dataChannel;
    this.strokes = [];
    this.currentStroke = null;
    this.isDrawing = false;
    this.color = '#FF3B30';
    this.lineWidth = 3;
    this.setupCanvas();
    this.setupDataChannel();
    this.setupEventListeners();
  }

  setupCanvas() {
    // Make canvas overlay the video
    this.canvas.style.position = 'absolute';
    this.canvas.style.top = '0';
    this.canvas.style.left = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none'; // We'll enable when drawing
    this.canvas.style.zIndex = '10';
  }

  setupDataChannel() {
    if (!this.dataChannel) return;

    this.dataChannel.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.type === 'stroke') {
        this.strokes.push(data.stroke);
        this.redraw();
      } else if (data.type === 'clear') {
        this.strokes = [];
        this.redraw();
      }
    };
  }

  setupEventListeners() {
    // We'll enable pointer events when annotation mode is active
    this.canvas.addEventListener('pointerdown', (e) => this.handlePointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    this.canvas.addEventListener('pointerup', () => this.handlePointerUp());
    this.canvas.addEventListener('pointerleave', () => this.handlePointerUp());
  }

  enable() {
    this.canvas.style.pointerEvents = 'auto';
  }

  disable() {
    this.canvas.style.pointerEvents = 'none';
    this.currentStroke = null;
    this.isDrawing = false;
  }

  handlePointerDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (this.canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (this.canvas.height / rect.height);

    this.currentStroke = {
      id: crypto.randomUUID(),
      points: [{ x, y }],
      color: this.color,
      lineWidth: this.lineWidth,
    };
    this.isDrawing = true;
  }

  handlePointerMove(e) {
    if (!this.isDrawing || !this.currentStroke) return;

    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (this.canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (this.canvas.height / rect.height);

    this.currentStroke.points.push({ x, y });
    this.redraw();
  }

  handlePointerUp() {
    if (!this.isDrawing || !this.currentStroke) return;

    this.strokes.push(this.currentStroke);
    this.broadcastStroke(this.currentStroke);
    this.currentStroke = null;
    this.isDrawing = false;
  }

  broadcastStroke(stroke) {
    if (this.dataChannel?.readyState === 'open') {
      this.dataChannel.send(JSON.stringify({ type: 'stroke', stroke }));
    }
  }

  redraw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (const stroke of this.strokes) {
      if (stroke.points.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Draw current stroke in progress
    if (this.currentStroke && this.currentStroke.points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(this.currentStroke.points[0].x, this.currentStroke.points[0].y);
      for (let i = 1; i < this.currentStroke.points.length; i++) {
        ctx.lineTo(this.currentStroke.points[i].x, this.currentStroke.points[i].y);
      }
      ctx.strokeStyle = this.currentStroke.color;
      ctx.lineWidth = this.currentStroke.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  clear() {
    this.strokes = [];
    this.redraw();
    if (this.dataChannel?.readyState === 'open') {
      this.dataChannel.send(JSON.stringify({ type: 'clear' }));
    }
  }

  setColor(color) {
    this.color = color;
  }

  setLineWidth(width) {
    this.lineWidth = width;
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.redraw();
  }
}