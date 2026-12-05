import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { useCallStore } from '../../store/callStore.js';
import { callService } from '../../services/call.service.js';
import { mediaService } from '../../services/media.service.js';
import Avatar from '../ui/Avatar.jsx';

export default function ChatHeader({ conversation }) {
  const me = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);
  const activeCall = useCallStore((s) => s.activeCall);
  if (!conversation) return null;

  const other = (conversation.members || []).find((m) => m.id !== me?.id);
  const name = conversation.name || other?.displayName || other?.name || 'Unknown';

  const startCall = async (callType) => {
    if (activeCall) {
      toast('You are already in a call', 'error');
      return;
    }
    try {
      const res = await callService.invite(conversation.id, callType);
      // The backend wraps the call DTO as { success, data: { id, ... } }.
      const call = res?.data || res;
      await mediaService.joinCall(call.id, { withVideo: callType === 'video' });
      useCallStore.getState().startCall({
        callId: call.id,
        type: callType === 'video' ? 'video' : 'audio',
        direction: 'outgoing',
        peerId: other?.id,
        peerName: name
      });
    } catch (e) {
      toast(e.message || 'Could not start the call', 'error');
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/10 bg-zinc-900 px-4">
      <Avatar
        name={name}
        src={conversation.isGroup ? undefined : other?.avatarUrl}
        size={38}
        online={conversation.isGroup ? undefined : other?.online}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-zinc-100">{name}</p>
        <p className="truncate text-xs text-zinc-500">
          {conversation.isGroup
            ? `${(conversation.members || []).length} members`
            : other?.online
              ? 'Online'
              : 'Offline'}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {!conversation.isGroup && (
          <>
            <button
              onClick={() => startCall('audio')}
              title="Voice call"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-lg transition-colors hover:bg-brand-500/15"
            >
              📞
            </button>
            <button
              onClick={() => startCall('video')}
              title="Video call"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-lg transition-colors hover:bg-brand-500/15"
            >
              🎥
            </button>
          </>
        )}
        <button
          onClick={() => toast('Conversation options arrive with the next pass', 'info')}
          title="More"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-lg transition-colors hover:bg-white/10"
        >
          ⋯
        </button>
      </div>
    </header>
  );
}
