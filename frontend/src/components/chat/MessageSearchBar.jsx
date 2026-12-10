import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ChevronUp, ChevronDown } from 'lucide-react';
import { useMessageStore } from '../../store/messageStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Avatar from '../ui/Avatar.jsx';

const timeFmt = (ts) =>
  new Date(Number(ts || Date.now())).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * In-conversation message search. Messages are E2EE, so plaintext search runs
 * client-side over the decrypted messages already held in the message store.
 */
export default function MessageSearchBar({ conversation, onClose }) {
  const messages = useMessageStore((s) =>
    conversation?.id ? s.byConversation[conversation.id] : undefined
  );
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !Array.isArray(messages)) return [];
    return messages.filter(
      (m) =>
        !m.deleted &&
        (String(m.content || '').toLowerCase().includes(q) ||
          String(m.senderName || '').toLowerCase().includes(q))
    );
  }, [query, messages]);

  useEffect(() => setCursor(0), [query]);

  const jumpTo = (m) => {
    const el = document.getElementById(`msg-${m.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-primary');
      setTimeout(() => el.classList.remove('ring-2', 'ring-primary'), 1600);
    } else {
      useUiStore.getState().toast('Message is not loaded — scroll up to load history', 'info');
    }
  };

  const step = (dir) => {
    if (results.length === 0) return;
    const next = (cursor + dir + results.length) % results.length;
    setCursor(next);
    jumpTo(results[next]);
  };

  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-secondary px-4">
      <Search size={14} className="shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') step(e.shiftKey ? -1 : 1);
          if (e.key === 'Escape') onClose();
        }}
        placeholder="Search in conversation…"
        className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
      {query.trim() && (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
          {results.length === 0 ? '0' : `${cursor + 1}/${results.length}`}
        </span>
      )}
      {results.length > 0 && (
        <>
          <button
            onClick={() => step(-1)}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="Previous match"
          >
            <ChevronUp size={14} />
          </button>
          <button
            onClick={() => step(1)}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="Next match"
          >
            <ChevronDown size={14} />
          </button>
        </>
      )}
      <button
        onClick={onClose}
        className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="Close search"
      >
        <X size={14} />
      </button>
    </div>
  );
}
