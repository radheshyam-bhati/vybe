import { useFriendStore } from '../../store/friendStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { friendService } from '../../services/friend.service.js';
import { conversationService } from '../../services/conversation.service.js';
import Avatar from '../ui/Avatar.jsx';

export default function ContactList() {
  const friends = useFriendStore((s) => s.friends);
  const requests = useFriendStore((s) => s.requests);
  const me = useAuthStore((s) => s.user);
  const setActive = useConversationStore((s) => s.setActive);

  const openDm = async (friend) => {
    const userId = friend.id || friend.userId || friend.friendId;
    const conv = await conversationService.create(userId);
    useConversationStore.getState().upsert(conv);
    useConversationStore.getState().bump(conv.id, { unreadCount: 0 });
    setActive(conv.id);
  };

  const accept = async (id) => {
    await friendService.accept(id);
    useFriendStore.getState().load();
  };

  const reject = async (id) => {
    await friendService.reject(id);
    useFriendStore.getState().load();
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/10 p-4">
        <h2 className="text-sm font-semibold text-zinc-200">Contacts</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {requests.length > 0 && (
          <div className="mb-3">
            <p className="px-2 py-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              Friend requests
            </p>
            {requests.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-white/5">
                <Avatar name={r.fromName || 'User'} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{r.fromName}</p>
                </div>
                <button
                  onClick={() => accept(r.id)}
                  className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-500"
                >
                  Accept
                </button>
                <button
                  onClick={() => reject(r.id)}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/20"
                >
                  Decline
                </button>
              </div>
            ))}
          </div>
        )}

        <p className="px-2 py-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
          Friends
        </p>
        {friends.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-zinc-500">
            No contacts yet. Add friends to start chatting.
          </p>
        ) : (
          friends.map((f) => {
            const name = f.displayName || f.username || f.name || 'Unknown';
            const online = !!f.online;
            const userId = f.id || f.userId || f.friendId;
            return (
              <button
                key={f.id}
                onClick={() => openDm(f)}
                className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-white/5"
              >
                <Avatar name={name} src={f.avatarUrl} size={40} online={online} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{name}</p>
                  <p className="text-xs text-zinc-500">{online ? 'Online' : 'Offline'}</p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
