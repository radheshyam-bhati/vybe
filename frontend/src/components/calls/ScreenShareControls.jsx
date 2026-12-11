import { useState, useRef, useEffect } from 'react';
import {
  Monitor,
  AppWindow,
  Globe,
  Crop,
  ScreenShare,
  Check,
  X,
  Share,
  Square,
  Sparkles,
  Target,
  Zap,
  Pencil,
} from 'lucide-react';
import { mediaService } from '../../services/media.service.js';
import { startScreenShare, isScreenShareSupported, ScreenShareMode, ScreenShareViewerController, ScreenAnnotationLayer } from '../../services/screenShare.service.js';
import { useCallStore } from '../../store/callStore.js';
import { useUiStore } from '../../store/uiStore.js';

/**
 * Screen Share Controls Component
 * Provides mode selection, quality controls, and annotation tools
 */
export default function ScreenShareControls({ onClose }) {
  const toast = useUiStore((s) => s.toast);
  const [isSharing, setIsSharing] = useState(false);
  const [mode, setMode] = useState(ScreenShareMode.FULL);
  const [showRegionSelector, setShowRegionSelector] = useState(false);
  const [viewerQuality, setViewerQuality] = useState('auto');
  const [showAnnotation, setShowAnnotation] = useState(false);
  const [annotationColor, setAnnotationColor] = useState('#FF3B30');
  const [annotationWidth, setAnnotationWidth] = useState(3);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const viewerControllerRef = useRef(null);
  const annotationLayerRef = useRef(null);
  const regionRef = useRef(null);

  const modes = [
    { value: ScreenShareMode.FULL, label: 'Entire Screen', Icon: Monitor, desc: 'Share all monitors' },
    { value: ScreenShareMode.WINDOW, label: 'Window', Icon: AppWindow, desc: 'Share a specific app window' },
    { value: ScreenShareMode.TAB, label: 'Browser Tab', Icon: Globe, desc: 'Share a browser tab with audio' },
    { value: ScreenShareMode.REGION, label: 'Custom Region', Icon: Crop, desc: 'Select a custom area' },
  ];

  const handleStartShare = async () => {
    try {
      let options = { mode, downscaleForViewers: true };

      if (mode === ScreenShareMode.REGION && regionRef.current) {
        options.region = regionRef.current;
      }

      const stream = await startScreenShare(options);
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];

      // Create LiveKit track with simulcast
      const { LocalVideoTrack, LocalAudioTrack, Track } = await import('livekit-client');
      const lkTrack = new LocalVideoTrack(videoTrack, undefined, false);

      // Publish to room
      const room = mediaService.getRoom();
      if (room) {
        await room.localParticipant.publishTrack(lkTrack, {
          name: 'screen_share',
          source: Track.Source.ScreenShare,
          simulcast: true,
          videoCodec: 'vp9',
          videoEncoding: {
            maxBitrate: 3000000,
            maxFramerate: 15,
          },
        });
        if (audioTrack) {
          const lkAudioTrack = new LocalAudioTrack(audioTrack, undefined, false);
          await room.localParticipant.publishTrack(lkAudioTrack, {
            name: 'screen_share_audio',
            source: Track.Source.ScreenShareAudio,
          });
        }
      }

      // Set up viewer controller if we have a video element
      if (videoRef.current) {
        viewerControllerRef.current = new ScreenShareViewerController(videoRef.current, lkTrack);
      }

      // Set up annotation layer
      if (canvasRef.current) {
        const dataChannel = room?.localParticipant?.createDataChannel('annotations', {
          ordered: true,
          maxRetransmits: 3,
        });
        annotationLayerRef.current = new ScreenAnnotationLayer(canvasRef.current, dataChannel);
      }

      setIsSharing(true);
      useCallStore.getState().setScreenShare(true);
      toast('Screen sharing started', 'success');

      // Handle stream end
      videoTrack.onended = () => {
        handleStopShare();
      };
    } catch (error) {
      console.error('[ScreenShare] Failed to start:', error);
      toast(error.message || 'Failed to start screen share', 'error');
    }
  };

  const handleStopShare = async () => {
    try {
      await mediaService.toggleScreenShare();
      setIsSharing(false);
      useCallStore.getState().setScreenShare(false);
      setShowAnnotation(false);

      if (viewerControllerRef.current) {
        viewerControllerRef.current.destroy();
        viewerControllerRef.current = null;
      }
      if (annotationLayerRef.current) {
        annotationLayerRef.current.disable();
        annotationLayerRef.current = null;
      }
      toast('Screen share stopped', 'info');
    } catch (error) {
      console.error('[ScreenShare] Failed to stop:', error);
    }
  };

  const handleRegionSelect = async () => {
    try {
      const region = await selectScreenRegion();
      regionRef.current = region;
      setMode(ScreenShareMode.REGION);
      setShowRegionSelector(false);
      toast(`Region selected: ${region.width}x${region.height}`, 'success');
    } catch (error) {
      if (error.message !== 'Region selection cancelled') {
        toast('Region selection failed', 'error');
      }
    }
  };

  const handleQualityChange = (quality) => {
    setViewerQuality(quality);
    if (viewerControllerRef.current) {
      viewerControllerRef.current.setQuality(quality);
    }
  };

  const handleAnnotationToggle = () => {
    const enabled = !showAnnotation;
    setShowAnnotation(enabled);
    if (annotationLayerRef.current) {
      if (enabled) {
        annotationLayerRef.current.enable();
        annotationLayerRef.current.setColor(annotationColor);
        annotationLayerRef.current.setLineWidth(annotationWidth);
      } else {
        annotationLayerRef.current.disable();
      }
    }
  };

  const handleClearAnnotations = () => {
    if (annotationLayerRef.current) {
      annotationLayerRef.current.clear();
    }
  };

  // Import selectScreenRegion dynamically
  let selectScreenRegion;
  useEffect(() => {
    import('../../services/screenShare.service.js').then(m => {
      selectScreenRegion = m.selectScreenRegion;
    });
  }, []);

  if (!isSharing) {
    const supported = isScreenShareSupported();
    return (
      <div className="screen-share-controls p-4 space-y-4">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2">
          <ScreenShare className="h-5 w-5 text-primary" />
          <span>Screen Share</span>
        </h3>

        {!supported && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            Screen sharing requires a desktop browser over HTTPS. This device/browser does not support{' '}
            <code className="font-mono">getDisplayMedia</code>.
          </div>
        )}

        <div className="space-y-2">
          {modes.map((m) => {
            const ModeIcon = m.Icon;
            return (
              <button
                key={m.value}
                onClick={() => setMode(m.value)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all ${
                  mode === m.value
                    ? 'border-primary/40 bg-primary/10 text-foreground'
                    : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <div className="h-9 w-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                  <ModeIcon className="h-4.5 w-4.5 text-zinc-200" />
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium">{m.label}</p>
                  <p className="text-xs text-zinc-500">{m.desc}</p>
                </div>
                {mode === m.value && <Check className="h-4 w-4 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>

        {mode === ScreenShareMode.REGION && (
          <button
            onClick={handleRegionSelect}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
          >
            {regionRef.current ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span>Region: {regionRef.current.width}x{regionRef.current.height}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); regionRef.current = null; }}
                  className="ml-2 text-zinc-500 hover:text-white"
                  aria-label="Clear region"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <Crop className="h-4 w-4" />
                <span>Select Custom Region</span>
              </>
            )}
          </button>
        )}

        <div className="pt-2 border-t border-white/10">
          <button
            onClick={handleStartShare}
            disabled={!supported || (mode === ScreenShareMode.REGION && !regionRef.current)}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Share className="h-4 w-4" />
            <span>Start Sharing</span>
          </button>
        </div>

        <button
          onClick={onClose}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10 text-sm"
        >
          Cancel
        </button>
      </div>
    );
  }

  // Active sharing controls
  return (
    <div className="screen-share-active-controls p-4 space-y-4 border-t border-white/10">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2 text-green-400">
          <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
          Sharing Screen
        </h3>
        <button
          onClick={handleStopShare}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/90 text-white text-sm hover:bg-red-500"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          <span>Stop</span>
        </button>
      </div>

      {/* Viewer Quality Control */}
      <div className="space-y-2">
        <label className="text-xs text-zinc-500 uppercase tracking-wider">Viewer Quality</label>
        <div className="flex gap-2">
          {[
            { id: 'auto', label: 'Auto', Icon: Sparkles },
            { id: 'high', label: 'High', Icon: Target },
            { id: 'low', label: 'Low', Icon: Zap },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => handleQualityChange(id)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                viewerQuality === id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Annotation Tools */}
      <div className="space-y-2">
        <label className="text-xs text-zinc-500 uppercase tracking-wider">Annotations</label>
        <div className="flex items-center gap-2">
          <button
            onClick={handleAnnotationToggle}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
              showAnnotation
                ? 'bg-yellow-500/20 border border-yellow-500/50 text-yellow-400'
                : 'bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>{showAnnotation ? 'Drawing' : 'Annotate'}</span>
          </button>
          {showAnnotation && (
            <button
              onClick={handleClearAnnotations}
              className="px-3 py-2 rounded-lg text-sm text-zinc-400 bg-white/5 border border-white/10 hover:bg-white/10"
            >
              Clear
            </button>
          )}
        </div>

        {showAnnotation && (
          <div className="flex items-center gap-4 p-2 rounded-lg bg-white/5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Color</span>
              <input
                type="color"
                value={annotationColor}
                onChange={(e) => {
                  setAnnotationColor(e.target.value);
                  if (annotationLayerRef.current) {
                    annotationLayerRef.current.setColor(e.target.value);
                  }
                }}
                className="w-8 h-8 rounded border-0 cursor-pointer"
              />
            </div>
            <div className="flex items-center gap-2 flex-1">
              <span className="text-xs text-zinc-500">Width</span>
              <input
                type="range"
                min="1"
                max="10"
                value={annotationWidth}
                onChange={(e) => {
                  const w = parseInt(e.target.value);
                  setAnnotationWidth(w);
                  if (annotationLayerRef.current) {
                    annotationLayerRef.current.setLineWidth(w);
                  }
                }}
                className="flex-1"
              />
              <span className="text-xs text-zinc-500 w-6">{annotationWidth}px</span>
            </div>
          </div>
        )}
      </div>

      {/* Video preview with annotation overlay */}
      <div className="relative rounded-xl overflow-hidden border border-white/10 bg-zinc-900 aspect-video">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-contain"
        />
        <canvas
          ref={canvasRef}
          className="absolute top-0 left-0 w-full h-full"
        />
      </div>
    </div>
  );
}