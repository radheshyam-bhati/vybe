import { useEffect, useRef, useState } from 'react';
import { X, Search, Users, Loader2, Check } from 'lucide-react';
import { useFriendStore } from '../../store/friendStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { conversationService } from '../../services/conversation.service.js';
import { friendService } from '../../services/friend.service.js';
import Avatar from '../ui/Avatar.jsx';

/**
 * Create-group dialog: pick friends, name the group, POST /api/conversations.
 */
export default function CreateGroupDialog({ onClose }) {
  const friends = useFriendStore((s) => s.friends);
  const toast = useUiStore((s) => s.toast);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState([]); // friend objects
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Debounced people search (friends + global user search)
  useEffect(() => {
    clearTimeout(timer.current);
    if (!query.trim() || query.trim().length < 2) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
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
    return () => clearTimeout(timer.current);
  }, [query]);

  const isSelected = (u) => selected.some((s) => s.id === u.id);
  const toggle = (u) => {
    setSelected((prev) =>
      isSelected(u) ? prev.filter((s) => s.id !== u.id) : [...prev, u]
    );
  };

  const candidates = query.trim().length >= 2 ? results : friends || [];

  const create = async () => {
    if (!name.trim() || selected.length === 0) return;
    setBusy(true);
    try {
      const conv = await conversationService.createGroup({
        name: name.trim(),
        memberIds: selected.map((u) => u.id)
      });
      useConversationStore.getState().upsert(conv?.data || conv);
      useConversationStore.getState().setActive((conv?.data || conv)?.id);
      toast('Group created', 'success');
      onClose();
    } catch (e) {
      toast(e.message || 'Could not create group', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
            <Users size={15} /> New group
          </h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3 border-b border-border p-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Group name"
            maxLength={60}
            className="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="relative">
            <Search size={13} className="absolute top-2.5 left-3 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people to add…"
              className="w-full rounded-lg border border-border bg-input py-2 pr-3 pl-9 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {searching ? (
            <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
          ) : candidates.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              {query.trim() ? 'No users found.' : 'No friends yet — search for people above.'}
            </p>
          ) : (
            candidates.map((u) => {
              const name2 = u.displayName || u.username || u.name || 'User';
              const sel = isSelected(u);
              return (
                <button
                  key={u.id}
                  onClick={() => toggle(u)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                    sel ? 'bg-primary/10' : 'hover:bg-accent/50'
                  }`}
                >
                  <Avatar name={name2} src={u.avatarUrl} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{name2}</p>
                    <p className="truncate text-[10px] text-muted-foreground">@{u.username || 'user'}</p>
                  </div>
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded border text-[10px] ${
                      sel ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                    }`}
                  >
                    {sel ? <Check size={12} /> : null}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <span className="text-[11px] text-muted-foreground">
            {selected.length} selected
          </span>
          <button
            onClick={create}
            disabled={busy || !name.trim() || selected.length === 0}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy && <Loader2 size={12} className="animate-spin" />}
            Create group
          </button>
        </div>
      </div>
    </div>
  );
}
