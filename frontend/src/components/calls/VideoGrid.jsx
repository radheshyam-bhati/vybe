import { useCallback, useMemo, useRef, useState } from 'react';
import { UserPlus } from 'lucide-react';
import Spinner from '../ui/Spinner.jsx';
import ParticipantVideo from './ParticipantVideo.jsx';
import { computeOptimalGrid, useStageSize } from './ResponsiveLayoutManager.js';

export default function VideoGrid({
  localParticipant,
  remoteParticipants,
  cameraElements,
  localVideoRef,
  user,
  connected,
  isMeeting,
  videoOff,
  muted,
  onOpenInvite,
}) {
  const containerRef = useRef(null);
  const stageSize = useStageSize(containerRef);
  const [streamDims, setStreamDims] = useState(() => ({}));

  const handleDimensionsChange = useCallback((sid, info) => {
    setStreamDims((prev) => {
      const existing = prev[sid];
      if (existing && existing.width === info.width && existing.height === info.height) {
        return prev;
      }
      return { ...prev, [sid]: info };
    });
  }, []);

  const totalCount = remoteParticipants.length + 1;

  const layout = useMemo(() => {
    const aspectRatios = [
      streamDims.local?.aspectRatio,
      ...remoteParticipants.map((p) => streamDims[p.sid]?.aspectRatio),
    ].filter(Boolean);

    return computeOptimalGrid({
      width: stageSize.width,
      height: stageSize.height,
      count: totalCount,
      aspectRatios,
      gap: 12,
    });
  }, [stageSize.width, stageSize.height, totalCount, streamDims, remoteParticipants]);

  return (
    <div ref={containerRef} className="relative h-full w-full min-h-0 flex-1 overflow-hidden">
      <div
        className="grid h-full w-full min-h-0"
        style={{
          gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
          gap: `${layout.gap}px`,
        }}
      >
        {remoteParticipants.map((p) => (
          <ParticipantVideo
            key={p.sid}
            sid={p.sid}
            name={p.name}
            isLocal={false}
            videoEnabled={p.videoEnabled}
            audioEnabled={p.audioEnabled}
            isSpeaking={p.isSpeaking}
            element={cameraElements.get(p.sid) || null}
            tileWidth={layout.tileWidth}
            tileHeight={layout.tileHeight}
            onDimensionsChange={handleDimensionsChange}
          />
        ))}

        {/* Local Self Tile */}
        <ParticipantVideo
          sid={localParticipant?.sid || 'local'}
          name={user?.displayName || 'You'}
          avatarUrl={user?.avatarUrl}
          isLocal
          videoEnabled={!videoOff}
          audioEnabled={!muted}
          isSpeaking={localParticipant?.isSpeaking}
          localVideoRef={localVideoRef}
          tileWidth={layout.tileWidth}
          tileHeight={layout.tileHeight}
          onDimensionsChange={handleDimensionsChange}
        >
          {/* Show joining overlay ONLY while genuinely connecting */}
          {remoteParticipants.length === 0 && !connected && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 backdrop-blur-xs">
              <div className="flex items-center gap-2.5 rounded-2xl bg-black/75 px-5 py-3 text-xs font-medium text-white">
                <Spinner size={15} />
                <span>Joining room…</span>
              </div>
            </div>
          )}

          {/* Non-blocking top-left waiting pill once connected */}
          {remoteParticipants.length === 0 && connected && (
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-xs text-white backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>{isMeeting ? 'Waiting for others to join' : 'Ringing…'}</span>
              {isMeeting && (
                <button
                  onClick={onOpenInvite}
                  className="ml-1 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <UserPlus size={11} />
                  <span>Invite</span>
                </button>
              )}
            </div>
          )}
        </ParticipantVideo>
      </div>
    </div>
  );
}
