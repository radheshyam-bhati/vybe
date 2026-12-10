import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, MessageSquare, Settings, Phone, Shield, UserPlus } from 'lucide-react';
import { useUiStore } from '../../store/uiStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { useFriendStore } from '../../store/friendStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { friendService } from '../../services/friend.service.js';
import { conversationService } from '../../services/conversation.service.js';
import Avatar from '../ui/Avatar.jsx';

const ACTIONS = [
  { id: 'new-chat', label: 'New conversation', icon: MessageSquare, hint: 'Search people above', to: '/' },
  { id: 'calls', label: 'Calls & meetings', icon: Phone, to: '/calls' },
  { id: 'settings', label: 'Settings', icon: Settings, to: '/settings' }
];

/**
 * Cmd/Ctrl+K global search: jumps to conversations, finds users to DM,
 * and exposes quick navigation actions.
 */
export default function GlobalSearch() {
  const open = useUiStore((s) => s.globalSearchOpen);
  const setOpen = useUiStore((s) => s.setGlobalSearchOpen);
  const conversations = useConversationStore((s) => s.conversations);
  const friends = useFriendStore((s) => s.friends);
  const me = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const [q, setQ] = useState('');
  const [users, setUsers] = useState([]);
  const [searching, setSearching] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const timer = useRef(null);

  // Global hotkey
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useUiStore.getState().globalSearchOpen);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQ('');
      setUsers([]);
      setIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  // Debounced user search
  useEffect(() => {
    clearTimeout(timer.current);
    if (!q.trim() || q.trim().length < 2) {
      setUsers([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await friendService.search(q.trim());
        setUsers(Array.isArray(res) ? res : []);
      } catch {
        setUsers([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer.current);
  }, [q]);

  if (!open) return null;

  const query = q.trim().toLowerCase();
  const convMatches = query
    ? (conversations || []).filter((c) => {
        const name =
          c.name ||
          (c.members || []).find((m) => m.id !== me?.id)?.displayName ||
          '';
        return String(name).toLowerCase().includes(query);
      })
    : [];

  const friendMatches = query
    ? (friends || []).filter((f) =>
        [f.displayName, f.username, f.name].some((v) => String(v || '').toLowerCase().includes(query))
      )
    : [];

  const flat = [];
  convMatches.slice(0, 5).forEach((c) => flat.push({ kind: 'conv', data: c }));
  users.slice(0, 5).forEach((u) => flat.push({ kind: 'user', data: u }));
  friendMatches.slice(0, 5).forEach((f) => flat.push({ kind: 'friend', data: f }));
  if (!query) ACTIONS.forEach((a) => flat.push({ kind: 'action', data: a }));

  const select = async (item) => {
    setOpen(false);
    if (item.kind === 'conv') {
      useConversationStore.getState().setActive(item.data.id);
      navigate('/');
    } else if (item.kind === 'action') {
      navigate(item.data.to);
    } else {
      const u = item.data;
      try {
        const conv = await conversationService.create(u.id || u.userId || u.friendId);
        useConversationStore.getState().upsert(conv);
        useConversationStore.getState().setActive(conv.id);
        navigate('/');
      } catch {
        /* toast handled by caller surfaces */
      }
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && flat[index]) {
      select(flat[index]);
    }
  };

  const convName = (c) =>
    c.name ||
    (c.members || []).find((m) => m.id !== me?.id)?.displayName ||
    'Conversation';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 pt-[15vh] backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search size={16} className="shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search conversations and people…"
            className="h-12 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[50vh] overflow-y-auto p-2">
          {flat.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              {searching ? 'Searching…' : 'No results found.'}
            </p>
          )}
          {flat.map((item, i) => {
            const active = i === index;
            if (item.kind === 'conv') {
              const c = item.data;
              const other = (c.members || []).find((m) => m.id !== me?.id);
              return (
                <button
                  key={`c-${c.id}`}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => select(item)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${
                    active ? 'bg-accent' : ''
                  }`}
                >
                  <Avatar name={convName(c)} size={32} online={other?.online} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{convName(c)}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {c.isGroup ? 'Group' : 'Direct message'}
                    </p>
                  </div>
                  <MessageSquare size={14} className="text-muted-foreground" />
                </button>
              );
            }
            if (item.kind === 'action') {
              const a = item.data;
              return (
                <button
                  key={`a-${a.id}`}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => select(item)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${
                    active ? 'bg-accent' : ''
                  }`}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent">
                    <a.icon size={14} className="text-muted-foreground" />
                  </span>
                  <p className="text-xs font-medium text-foreground">{a.label}</p>
                </button>
              );
            }
            const u = item.data;
            const name = u.displayName || u.username || u.name || 'User';
            const Icon = item.kind === 'friend' ? MessageSquare : UserPlus;
            return (
              <button
                key={`u-${u.id}`}
                onMouseEnter={() => setIndex(i)}
                onClick={() => select(item)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${
                  active ? 'bg-accent' : ''
                }`}
              >
                <Avatar name={name} src={u.avatarUrl} size={32} online={u.online} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{name}</p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    @{u.username || 'user'} · {item.kind === 'friend' ? 'Friend' : 'Search result'}
                  </p>
                </div>
                <Icon size={14} className="text-muted-foreground" />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-border px-4 py-2 font-mono text-[10px] text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span className="ml-auto">⌘K</span>
        </div>
      </div>
    </div>
  );
}
