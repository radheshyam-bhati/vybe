import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, VideoOff } from 'lucide-react';
import Avatar from '../ui/Avatar.jsx';
import { classifyVideoDimensions } from './ResponsiveLayoutManager.js';

export default function ParticipantVideo({
  sid,
  name,
  avatarUrl,
  isLocal = false,
  videoEnabled = true,
  audioEnabled = true,
  isSpeaking = false,
  element = null,
  localVideoRef = null,
  compact = false,
  tileWidth = 0,
  tileHeight = 0,
  onDimensionsChange,
  children,
}) {
  const hostRef = useRef(null);
  const [dims, setDims] = useState({ width: 0, height: 0, orientation: 'landscape' });

  // Attach remote LiveKit video element without recreating tracks
  useEffect(() => {
    if (isLocal) return;
    const host = hostRef.current;
    if (!host || !element) return;

    host.innerHTML = '';
    element.playsInline = true;
    element.autoplay = true;
    element.muted = true; // Audio plays via dedicated <audio> track; muting video avoids autoplay blocks
    host.appendChild(element);
    element.play?.().catch(() => {});

    const reportDims = () => {
      const w = element.videoWidth || 0;
      const h = element.videoHeight || 0;
      if (w > 0 && h > 0) {
        const classified = classifyVideoDimensions(w, h);
        setDims({ width: w, height: h, orientation: classified.orientation });
        onDimensionsChange?.(sid, { width: w, height: h, ...classified });
      }
    };

    reportDims();
    element.addEventListener('loadedmetadata', reportDims);
    element.addEventListener('resize', reportDims);
    return () => {
      element.removeEventListener('loadedmetadata', reportDims);
      element.removeEventListener('resize', reportDims);
      if (host.contains(element)) host.removeChild(element);
    };
  }, [isLocal, element, sid, onDimensionsChange]);

  // Report local <video> metadata dimensions
  useEffect(() => {
    if (!isLocal) return;
    const el = localVideoRef?.current;
    if (!el) return;

    const reportDims = () => {
      const w = el.videoWidth || 0;
      const h = el.videoHeight || 0;
      if (w > 0 && h > 0) {
        const classified = classifyVideoDimensions(w, h);
        setDims({ width: w, height: h, orientation: classified.orientation });
        onDimensionsChange?.(sid, { width: w, height: h, ...classified });
      }
    };

    reportDims();
    el.addEventListener('loadedmetadata', reportDims);
    el.addEventListener('resize', reportDims);
    return () => {
      el.removeEventListener('loadedmetadata', reportDims);
      el.removeEventListener('resize', reportDims);
    };
  }, [isLocal, localVideoRef, videoEnabled, sid, onDimensionsChange]);

  // Preserve natural aspect ratio for portrait streams or mismatched container ratios
  const tileIsLandscape = !tileWidth || !tileHeight || tileWidth >= tileHeight;
  const shouldContain =
    dims.orientation === 'portrait' ||
    (dims.orientation === 'landscape' && !tileIsLandscape);
  const videoFitClass = shouldContain ? 'object-contain' : 'object-cover';

  // Apply className to attached remote element dynamically
  useEffect(() => {
    if (!isLocal && element) {
      element.className = `h-full w-full ${videoFitClass}`;
    }
  }, [isLocal, element, videoFitClass]);

  const hasVideo = isLocal ? videoEnabled : Boolean(element && videoEnabled);

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden border bg-secondary transition-all duration-200 ${compact ? 'rounded-xl' : 'rounded-2xl shadow-sm'
        } ${isSpeaking
          ? 'border-success ring-2 ring-[#35C98A]/35'
          : 'border-zinc-200/80 dark:border-border'
        }`}
    >
      {hasVideo ? (
        isLocal ? (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full -scale-x-100 ${videoFitClass}`}
          />
        ) : (
          <div ref={hostRef} className="h-full w-full" />
        )
      ) : (
        <div className="flex flex-col items-center justify-center gap-2">
          <Avatar name={name} src={avatarUrl} size={compact ? 'sm' : 'xl'} />
          {!compact && (
            <span className="text-xs font-medium text-zinc-400">
              {isLocal ? 'Your camera is off' : 'Camera off'}
            </span>
          )}
        </div>
      )}

      {children}

      {/* Name & Audio/Video Status Pill */}
      <div
        className={`absolute z-10 flex items-center gap-1.5 rounded-full bg-black/65 text-white backdrop-blur-md ${compact ? 'inset-x-1.5 bottom-1.5 justify-between px-2 py-0.5 text-[10px]' : 'bottom-3 left-3 px-3 py-1 text-xs font-medium'
          }`}
      >
        <span className={compact ? 'truncate' : 'max-w-40 truncate'}>
          {isLocal ? 'You' : name}
        </span>
        <span className="flex items-center gap-1">
          {!audioEnabled ? (
            <MicOff size={compact ? 10 : 12} className="text-red-400" />
          ) : compact ? (
            <Mic size={10} className="text-emerald-400" />
          ) : null}
          {compact && !videoEnabled && <VideoOff size={10} className="text-zinc-400" />}
        </span>
      </div>
    </div>
  );
}
