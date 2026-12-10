import { useState } from 'react';
import { useFriendStore } from '../../store/friendStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { friendService } from '../../services/friend.service.js';
import { conversationService } from '../../services/conversation.service.js';
import { useUiStore } from '../../store/uiStore.js';
import Avatar from '../ui/Avatar.jsx';
import UserCardModal from '../user/UserCardModal.jsx';

function RequestRow({ req, direction, onDone }) {
  const toast = useUiStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const other = direction === 'incoming' ? req.sender : req.receiver;
  const name = other?.displayName || other?.username || 'User';

  const act = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, 'success');
      onDone();
    } catch (e) {
      toast(e.message || 'Action failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-accent/40">
      <Avatar name={name} src={other?.avatarUrl} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-foreground">{name}</p>
        <p className="truncate text-[10px] text-muted-foreground">
          @{other?.username || 'user'}
          {direction === 'outgoing' ? ' · request sent' : ''}
        </p>
      </div>
      {direction === 'incoming' ? (
        <>
          <button
            onClick={() => act(() => friendService.acceptRequest(req.id), 'Request accepted')}
            disabled={busy}
            className="rounded-md bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Accept
          </button>
          <button
            onClick={() => act(() => friendService.declineRequest(req.id), 'Request declined')}
            disabled={busy}
            className="rounded-md bg-accent px-2.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            Decline
          </button>
        </>
      ) : (
        <button
          onClick={() => act(() => friendService.cancelRequest(req.id), 'Request cancelled')}
          disabled={busy}
          className="rounded-md bg-accent px-2.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          Cancel
        </button>
      )}
    </div>
  );
}

export default function ContactList() {
  const friends = useFriendStore((s) => s.friends);
  const incoming = useFriendStore((s) => s.incoming);
  const outgoing = useFriendStore((s) => s.outgoing);
  const load = useFriendStore((s) => s.load);
  const setActive = useConversationStore((s) => s.setActive);
  const [profileUser, setProfileUser] = useState(null);

  const openDm = async (friend) => {
    const userId = friend.id || friend.userId || friend.friendId;
    const conv = await conversationService.create(userId);
    useConversationStore.getState().upsert(conv);
    useConversationStore.getState().bump(conv.id, { unreadCount: 0 });
    setActive(conv.id);
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto p-2">
      {incoming.length > 0 && (
        <div className="mb-3">
          <p className="px-2 pt-2 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
            Friend requests ({incoming.length})
          </p>
          {incoming.map((r) => (
            <RequestRow key={r.id} req={r} direction="incoming" onDone={load} />
          ))}
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="mb-3">
          <p className="px-2 pt-2 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
            Sent requests ({outgoing.length})
          </p>
          {outgoing.map((r) => (
            <RequestRow key={r.id} req={r} direction="outgoing" onDone={load} />
          ))}
        </div>
      )}

      <p className="px-2 pt-2 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
        Contacts
      </p>
      {friends.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-muted-foreground">
          No contacts yet. Search for people above to send a friend request.
        </p>
      ) : (
        friends.map((f) => {
          const name = f.displayName || f.username || f.name || 'Unknown';
          const online = !!f.online;
          return (
            <div
              key={f.id}
              className="group flex items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-accent/40"
            >
              <button onClick={() => setProfileUser(f)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Avatar name={name} src={f.avatarUrl} size={36} online={online} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{name}</p>
                  <p className={`truncate text-[10px] ${online ? 'text-emerald-500' : 'text-muted-foreground'}`}>
                    {online ? 'Active now' : 'Offline'}
                  </p>
                </div>
              </button>
              <button
                onClick={() => openDm(f)}
                className="rounded-md bg-accent px-2.5 py-1 text-[10px] font-semibold text-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-800"
              >
                Message
              </button>
            </div>
          );
        })
      )}

      {profileUser && <UserCardModal user={profileUser} onClose={() => setProfileUser(null)} />}
    </div>
  );
}
