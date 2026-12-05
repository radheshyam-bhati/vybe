import { useEffect, useRef, useState } from 'react';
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
  return other?.displayName || other?.name || 'Unknown';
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

export default function ConversationList() {
  const me = useAuthStore((s) => s.user);
  const conversations = useConversationStore((s) => s.conversations);
  const loading = useConversationStore((s) => s.loading);
  const activeId = useConversationStore((s) => s.activeConversationId);
  const setActive = useConversationStore((s) => s.setActive);
  const load = useConversationStore((s) => s.load);
  const toast = useUiStore((s) => s.toast);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef(null);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const users = await friendService.search(query.trim());
        setResults(Array.isArray(users) ? users : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(searchTimer.current);
  }, [query]);

  const openConversation = async (conv) => {
    setActive(conv.id);
    // Clear the unread badge for the opened conversation (MessageList owns
    // fetching + decrypting history when the active conversation changes).
    useConversationStore.getState().bump(conv.id, { unreadCount: 0 });
  };

  const startDm = async (user) => {
    setQuery('');
    setResults([]);
    try {
      const conv = await conversationService.create(user.id);
      useConversationStore.getState().upsert(conv);
      openConversation(conv);
    } catch (e) {
      toast(e.message || 'Could not start a conversation', 'error');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/10 p-3">
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500">
            🔍
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people…"
            className="h-10 w-full rounded-xl border border-white/10 bg-white/5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-brand-500/60 focus:outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.trim() ? (
          <div className="p-2">
            {searching ? (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            ) : results.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-500">No users found</p>
            ) : (
              results.map((u) => (
                <button
                  key={u.id}
                  onClick={() => startDm(u)}
                  className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-white/10"
                >
                  <Avatar name={u.displayName} src={u.avatarUrl} size={40} online={u.online} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-100">{u.displayName}</p>
                    <p className="truncate text-xs text-zinc-500">@{u.username}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : loading && conversations.length === 0 ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : conversations.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            No conversations yet. Search above to start chatting.
          </p>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            return (
              <button
                key={conv.id}
                onClick={() => openConversation(conv)}
                className={`flex w-full items-center gap-3 border-l-2 p-2.5 text-left transition-colors ${
                  isActive
                    ? 'border-brand-500 bg-brand-500/10'
                    : 'border-transparent hover:bg-white/5'
                }`}
              >
                <div className="relative">
                  {conv.isGroup ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-fuchsia-600 font-bold text-white">
                      {(conv.name || 'G')[0].toUpperCase()}
                    </div>
                  ) : (
                    <Avatar
                      name={convName(conv, me)}
                      src={(conv.members || []).find((m) => m.id !== me?.id)?.avatarUrl}
                      size={40}
                      online={(conv.members || []).find((m) => m.id !== me?.id)?.online}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-medium text-zinc-100">{convName(conv, me)}</p>
                    <span className="shrink-0 text-[10px] text-zinc-500">
                      {timeLabel(conv.lastMessage?.createdAt || conv.lastMessage?.timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-zinc-500">{preview(conv)}</p>
                    {conv.unreadCount > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
