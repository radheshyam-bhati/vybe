import ParticipantVideo from './ParticipantVideo.jsx';

export default function ParticipantFilmstrip({
  localParticipant,
  remoteParticipants,
  cameraElements,
  localVideoRef,
  user,
  videoOff,
  muted,
}) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 overflow-x-auto pb-1">
      <div className="aspect-video h-20 shrink-0 sm:h-24">
        <ParticipantVideo
          sid={localParticipant?.sid || 'local'}
          name={user?.displayName || 'You'}
          avatarUrl={user?.avatarUrl}
          isLocal
          videoEnabled={!videoOff}
          audioEnabled={!muted}
          isSpeaking={localParticipant?.isSpeaking}
          localVideoRef={localVideoRef}
          compact
        />
      </div>

      {remoteParticipants.map((p) => (
        <div key={p.sid} className="aspect-video h-20 shrink-0 sm:h-24">
          <ParticipantVideo
            sid={p.sid}
            name={p.name}
            isLocal={false}
            videoEnabled={p.videoEnabled}
            audioEnabled={p.audioEnabled}
            isSpeaking={p.isSpeaking}
            element={cameraElements.get(p.sid) || null}
            compact
          />
        </div>
      ))}
    </div>
  );
}
