import { useEffect, useRef } from 'react';
import { Monitor, Maximize2, Minimize2, Eye, EyeOff, LayoutGrid, Presentation } from 'lucide-react';
import ParticipantFilmstrip from './ParticipantFilmstrip.jsx';

function ScreenElementHost({ element, muted }) {
  const hostRef = useRef(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !element) return;
    host.innerHTML = '';
    element.className = 'h-full w-full object-contain';
    element.playsInline = true;
    element.autoplay = true;
    element.muted = true; // Ensures browser autoplay policy never blocks remote screen-share video
    host.appendChild(element);
    element.play?.().catch(() => {});
    return () => {
      if (host.contains(element)) host.removeChild(element);
    };
  }, [element, muted]);
  return <div ref={hostRef} className="h-full w-full" />;
}

export default function ScreenShareView({
  screenShare,
  localParticipant,
  remoteParticipants,
  cameraElements,
  localVideoRef,
  user,
  videoOff,
  muted,
  showThumbnails,
  presentationExpanded,
  immersiveMode,
  onToggleExpanded,
  onToggleThumbnails,
  onSwitchToGrid,
  onToggleImmersive,
}) {
  if (!screenShare) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {showThumbnails && !presentationExpanded && (
        <ParticipantFilmstrip
          localParticipant={localParticipant}
          remoteParticipants={remoteParticipants}
          cameraElements={cameraElements}
          localVideoRef={localVideoRef}
          user={user}
          videoOff={videoOff}
          muted={muted}
        />
      )}

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 shadow-lg dark:border-white/10">
        <ScreenElementHost element={screenShare.element} muted={screenShare.isLocal} />

        {/* Viewing indicator */}
        <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
          <Monitor size={13} className="text-emerald-400" />
          <span>
            {screenShare.isLocal ? 'You are sharing your screen' : `Viewing ${screenShare.name}'s screen`}
          </span>
        </div>

        {/* Non-intrusive Presentation View Controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full border border-white/15 bg-black/70 p-1 text-white backdrop-blur-md">
          <button
            onClick={onToggleExpanded}
            className="rounded-full p-1.5 transition-colors hover:bg-white/15"
            title={presentationExpanded ? 'Minimize shared screen' : 'Expand shared screen'}
          >
            {presentationExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            onClick={onToggleThumbnails}
            className="rounded-full p-1.5 transition-colors hover:bg-white/15"
            title={showThumbnails ? 'Hide participant thumbnails' : 'Show participant thumbnails'}
          >
            {showThumbnails ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            onClick={onSwitchToGrid}
            className="rounded-full p-1.5 transition-colors hover:bg-white/15"
            title="Switch to participant gallery view"
          >
            <LayoutGrid size={14} />
          </button>
          <button
            onClick={onToggleImmersive}
            className="rounded-full p-1.5 transition-colors hover:bg-white/15"
            title={immersiveMode ? 'Exit immersive presentation' : 'Immersive presentation mode'}
          >
            <Presentation size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
