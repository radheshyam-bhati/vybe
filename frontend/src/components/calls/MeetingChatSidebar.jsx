import { useEffect, useRef, useState } from 'react';
import { Send, X, MessageSquare, ChevronUp } from 'lucide-react';
import { callService } from '../../services/call.service.js';
import { mediaService, onMediaEvent } from '../../services/media.service.js';
import { useUiStore } from '../../store/uiStore.js';
import Spinner from '../ui/Spinner.jsx';

export default function MeetingChatSidebar({
  visible,
  meetingId,
  guestToken = null,
  onClose,
  onUnreadChange,
}) {
  const toast = useUiStore((s) => s.toast);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listContainerRef = useRef(null);
  const listEndRef = useRef(null);
  const seenIdsRef = useRef(new Set());

  const appendUnique = (incoming) => {
    setMessages((prev) => {
      const next = [...prev];
      for (const m of incoming) {
        if (!m?.id || seenIdsRef.current.has(m.id)) continue;
        seenIdsRef.current.add(m.id);
        next.push(m);
      }
      return next;
    });
  };

  // Load initial persisted history from DB
  useEffect(() => {
    if (!meetingId) return;
    let cancelled = false;
    setLoading(true);
    seenIdsRef.current.clear();
    callService
      .listMeetingMessages(meetingId, 0, 50, guestToken)
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.messages) ? data.messages : [];
        list.forEach((m) => m?.id && seenIdsRef.current.add(m.id));
        setMessages(list);
        setHasMore(!!data?.hasMore);
        setPage(0);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [meetingId, guestToken]);

  // Listen to real-time LiveKit DataChannel messages
  useEffect(() => {
    const unsub = onMediaEvent((event, payload) => {
      if (event === 'meeting-chat' && payload?.id) {
        appendUnique([payload]);
        if (!visible) {
          onUnreadChange?.((c) => c + 1);
        }
      }
    });
    return unsub;
  }, [visible, onUnreadChange]);

  // Clear unread count & scroll to latest when opened or new messages arrive
  useEffect(() => {
    if (visible) {
      onUnreadChange?.(0);
      const container = listContainerRef.current;
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
      listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [visible, messages.length, onUnreadChange]);

  const loadOlder = async () => {
    if (!meetingId || !hasMore || loading) return;
    const nextPage = page + 1;
    setLoading(true);
    try {
      const data = await callService.listMeetingMessages(meetingId, nextPage, 50, guestToken);
      const older = Array.isArray(data?.messages) ? data.messages : [];
      setMessages((prev) => {
        const fresh = older.filter((m) => m?.id && !seenIdsRef.current.has(m.id));
        fresh.forEach((m) => seenIdsRef.current.add(m.id));
        return [...fresh, ...prev];
      });
      setHasMore(!!data?.hasMore);
      setPage(nextPage);
    } catch {
      toast('Could not load older messages', 'error');
    } finally {
      setLoading(false);
    }
  };

  const send = async (e) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !meetingId || sending) return;
    setSending(true);
    try {
      const saved = await callService.sendMeetingMessage(meetingId, content, guestToken);
      if (saved) {
        appendUnique([saved]);
        mediaService.publishMeetingData({ type: 'meeting-chat', message: saved });
      }
      setDraft('');
    } catch (err) {
      toast(err?.message || 'Could not send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const fmtTime = (ts) => {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <aside
      aria-hidden={!visible}
      className={`fixed inset-y-0 right-0 z-40 flex min-h-0 flex-col border-l border-zinc-200 bg-white transition-all duration-300 ease-out dark:border-border dark:bg-secondary lg:static lg:z-auto ${
        visible
          ? 'w-80 translate-x-0 opacity-100'
          : 'pointer-events-none w-0 translate-x-full overflow-hidden border-l-0 opacity-0 lg:translate-x-0'
      }`}
    >
      <div className="flex w-80 shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-border">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-foreground" />
          <h3 className="font-heading text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-muted-foreground">
            Meeting Chat
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onClose?.()}
          className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-[#A3A3A3] dark:hover:bg-accent"
          title="Hide chat"
          aria-label="Hide meeting chat"
        >
          <X size={15} />
        </button>
      </div>

      <div
        ref={listContainerRef}
        className="min-h-0 w-80 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5"
      >
        {hasMore && (
          <button
            type="button"
            onClick={loadOlder}
            disabled={loading}
            className="flex w-full items-center justify-center gap-1 rounded-lg border border-border bg-card py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <ChevronUp size={12} />
            <span>{loading ? 'Loading…' : 'Load older messages'}</span>
          </button>
        )}

        {loading && messages.length === 0 ? (
          <div className="flex justify-center py-8">
            <Spinner size={18} />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            No messages yet. Messages are saved for the meeting.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="rounded-xl border border-border bg-card p-2.5 text-xs">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <span className="truncate max-w-36">{m.senderName}</span>
                  {m.isGuest && (
                    <span className="rounded bg-accent px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                      Guest
                    </span>
                  )}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">{fmtTime(m.createdAt)}</span>
              </div>
              <p className="break-words whitespace-pre-wrap text-foreground/90">{m.content}</p>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      <form
        onSubmit={send}
        className="w-80 shrink-0 border-t border-zinc-200 p-3 pb-20 dark:border-border"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message everyone…"
            className="h-10 flex-1 rounded-xl border border-border bg-input px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            title="Send message"
          >
            <Send size={15} />
          </button>
        </div>
      </form>
    </aside>
  );
}
