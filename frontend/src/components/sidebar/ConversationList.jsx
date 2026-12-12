import { useEffect, useRef, useState } from 'react';
import { Search, Info, Phone, Pin, Archive, ArchiveRestore, MessageSquare, Users } from 'lucide-react';
import { useConversationStore } from '../../store/conversationStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { friendService } from '../../services/friend.service.js';
import { conversationService } from '../../services/conversation.service.js';
import { useUiStore } from '../../store/uiStore.js';
import Avatar from '../ui/Avatar.jsx';
import Spinner from '../ui/Spinner.jsx';

function convName(conv, me) {
  if (conv.name) return conv.name;
  const other = (conv.members || []).find((m) => m.id !== me?.id);
  return other?.displayName || other?.name || (other?.username ? `@${other.username}` : 'Unknown');
}

function preview(conv) {
  const lm = conv.lastMessage;
  if (!lm) return 'No messages yet';
  return lm.content || '🔒 Encrypted message';
}

function timeLabel(ts) {
  if (!ts) return '';
  const d = new Date(Number(ts));
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function ConversationList({ filter = 'all', showOnlineContacts = [], onCallFriend }) {
  const me = useAuthStore((s) => s.user);
  const conversations = useConversationStore((s) => s.conversations);
  const loading = useConversationStore((s) => s.loading);
  const activeId = useConversationStore((s) => s.activeConversationId);
  const setActive = useConversationStore((s) => s.setActive);
  const load = useConversationStore((s) => s.load);
  const toast = useUiStore((s) => s.toast);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [discoverUsers, setDiscoverUsers] = useState([]);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState(null); // {x, y, conv}
  const [showArchived, setShowArchived] = useState(false);
  const searchTimer = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    load();
    friendService.discover()
      .then((users) => setDiscoverUsers(Array.isArray(users) ? users : []))
      .catch(() => {});
  }, [load]);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    const clean = query.trim().replace(/^@+/, '');
    if (!clean) {
      setResults([]);
      return;
    }
    if (clean.length < 2) {
      const lower = clean.toLowerCase();
      setResults(
        discoverUsers.filter(
          (u) =>
            u.username?.toLowerCase().includes(lower) ||
            u.displayName?.toLowerCase().includes(lower)
        )
      );
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const users = await friendService.search(clean);
        setResults(Array.isArray(users) ? users : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(searchTimer.current);
  }, [query, discoverUsers]);

  const openConversation = async (conv) => {
    setActive(conv.id);
    useConversationStore.getState().bump(conv.id, { unreadCount: 0 });
  };

  const startDm = async (user) => {
    setQuery('');
    setResults([]);
    try {
      const conv = await conversationService.create(user.id || user.userId || user.friendId);
      useConversationStore.getState().upsert(conv);
      openConversation(conv);
    } catch (e) {
      toast(e.message || 'Could not start a conversation', 'error');
    }
  };

  const toggleFlag = async (conv, kind) => {
    setMenu(null);
    try {
      const res = kind === 'pin'
        ? await conversationService.pin(conv.id)
        : await conversationService.archive(conv.id);
      const value = res?.pinned ?? res?.archived ?? res?.data?.pinned ?? res?.data?.archived;
      useConversationStore.getState().upsert({
        ...conv,
        [kind === 'pin' ? 'pinned' : 'archived']: value !== undefined ? value : !conv[kind === 'pin' ? 'pinned' : 'archived']
      });
    } catch (e) {
      toast(e.message || 'Could not update conversation', 'error');
    }
  };

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(null);
    };
    const onKey = (e) => e.key === 'Escape' && setMenu(null);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const base = (conversations || []).filter((c) =>
    filter === 'groups' ? c.isGroup : true
  );
  const archived = base.filter((c) => c.archived);
  const active = base
    .filter((c) => !c.archived)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const visible = showArchived ? archived : active;

  return (
    <div className="flex h-full flex-col">
      {/* Global Search */}
      <div className="p-3">
        <div className="relative">
          <Search size={14} className="absolute top-2.5 left-3 text-muted-foreground" />
          <input
            id="conv-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people, messages..."
            className="w-full rounded-md border border-border bg-input py-1.5 pr-4 pl-9 text-xs text-foreground transition-all placeholder:text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {query.trim() ? (
          <div>
            {searching ? (
              <div className="flex justify-center py-6"><Spinner /></div>
            ) : results.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No users found</p>
            ) : (
              <div className="space-y-1">
                {results.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => startDm(u)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-transparent p-2.5 text-left transition-all hover:border-border hover:bg-accent/50"
                  >
                    <Avatar name={u.displayName || u.username} src={u.avatarUrl} size={40} online={u.online} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {u.displayName || u.username}
                        </p>
                        {u.friend && (
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-500">
                            Friend
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">@{u.username}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground opacity-90 transition-opacity group-hover:opacity-100">
                      <MessageSquare size={11} /> Message
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : loading && conversations.length === 0 ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : visible.length === 0 ? (
          <div className="space-y-3 px-1 py-4">
            <p className="px-2 text-center text-xs text-muted-foreground">
              {showArchived
                ? 'No archived conversations.'
                : filter === 'groups'
                  ? 'No group conversations yet.'
                  : 'No conversations yet. Pick someone below or search by @username.'}
            </p>
            {!showArchived && filter !== 'groups' && discoverUsers.length > 0 && (
              <div className="space-y-1 pt-2">
                <div className="flex items-center gap-1.5 px-2 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                  <Users size={11} /> People on Vybe
                </div>
                {discoverUsers.slice(0, 8).map((u) => (
                  <button
                    key={u.id}
                    onClick={() => startDm(u)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-transparent p-2 text-left transition-all hover:border-border hover:bg-accent/50"
                  >
                    <Avatar name={u.displayName || u.username} src={u.avatarUrl} size={36} online={u.online} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {u.displayName || u.username}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">@{u.username}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary px-2 py-1 text-[10px] font-medium text-foreground group-hover:bg-primary group-hover:text-primary-foreground">
                      <MessageSquare size={10} /> Chat
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          visible.map((conv) => {
            const isActive = conv.id === activeId;
            const other = (conv.members || []).find((m) => m.id !== me?.id);
            return (
              <button
                key={conv.id}
                onClick={() => openConversation(conv)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ x: e.clientX, y: e.clientY, conv });
                }}
                className={`flex w-full items-center gap-3 rounded-lg p-2.5 text-left transition-all ${
                  isActive ? 'border border-border bg-accent' : 'hover:bg-accent/40'
                }`}
              >
                <div className="relative shrink-0">
                  {conv.isGroup ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 font-heading text-xs font-bold text-foreground">
                      {(conv.name || 'G')[0].toUpperCase()}
                    </div>
                  ) : (
                    <Avatar
                      name={convName(conv, me)}
                      src={other?.avatarUrl}
                      size={40}
                      online={other?.online}
                    />
                  )}
                  {conv.pinned && (
                    <Pin size={10} className="absolute -top-0.5 -right-0.5 rotate-45 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`truncate text-xs ${isActive ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'}`}>
                        {convName(conv, me)}
                      </span>
                      {!conv.isGroup && other?.username && (
                        <span className="truncate font-mono text-[10px] text-muted-foreground/80">
                          @{other.username}
                        </span>
                      )}
                      {conv.meetingId && (
                        <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                          Meeting
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {timeLabel(conv.lastMessage?.createdAt || conv.lastMessage?.timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className={`truncate text-xs ${isActive ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                      {preview(conv)}
                    </p>
                    {conv.unreadCount > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}

        {/* Archived toggle */}
        {!query.trim() && archived.length > 0 && (
          <button
            onClick={() => setShowArchived((v) => !v)}
            className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
          >
            {showArchived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
            {showArchived ? 'Back to conversations' : `Archived (${archived.length})`}
          </button>
        )}

        {/* Online Contacts section (Direct Hub only) */}
        {filter === 'all' && !query.trim() && showOnlineContacts.length > 0 && (
          <>
            <div className="flex items-center justify-between px-2 pt-4 pb-1">
              <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Online Contacts ({showOnlineContacts.length})
              </span>
              <Info size={12} className="text-muted-foreground" />
            </div>
            {showOnlineContacts.map((f) => {
              const name = f.displayName || f.username || f.name || 'Unknown';
              const userId = f.id || f.userId || f.friendId;
              return (
                <div
                  key={userId}
                  className="flex cursor-pointer items-center justify-between rounded-lg p-2 transition-all hover:bg-accent/30"
                  onClick={() => startDm(f)}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar name={name} src={f.avatarUrl} size={32} online />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{name}</p>
                      <p className="truncate text-[10px] text-emerald-500">Active now</p>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCallFriend?.(f, 'video');
                    }}
                    className="p-1 text-muted-foreground transition-colors hover:text-foreground"
                    title="Start Call"
                  >
                    <Phone size={14} />
                  </button>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* Conversation context menu (right-click) */}
      {menu && (
        <div
          ref={menuRef}
          className="fixed z-[70] w-44 overflow-hidden rounded-xl border border-border bg-popover py-1 shadow-2xl"
          style={{
            left: Math.min(menu.x, window.innerWidth - 190),
            top: Math.min(menu.y, window.innerHeight - 130)
          }}
        >
          <button
            onClick={() => toggleFlag(menu.conv, 'pin')}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
          >
            <Pin size={13} />
            {menu.conv.pinned ? 'Unpin conversation' : 'Pin conversation'}
          </button>
          <button
            onClick={() => toggleFlag(menu.conv, 'archive')}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
          >
            {menu.conv.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
            {menu.conv.archived ? 'Unarchive' : 'Archive'}
          </button>
        </div>
      )}
    </div>
  );
}
