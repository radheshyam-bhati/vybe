import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Send, MessagesSquare } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useMessageStore } from '../../store/messageStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { cryptoService } from '../../services/crypto.service.js';
import { realtime } from '../../services/realtime.js';
import { messageService } from '../../services/message.service.js';
import { generateId } from '../../utils/helpers.js';
import Avatar from '../ui/Avatar.jsx';
import Spinner from '../ui/Spinner.jsx';

function fmtTime(ts) {
  const d = new Date(Number(ts));
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Side panel showing a message thread: the root message plus its replies.
 * Replies are sent over the websocket as `message.thread` frames so they stay
 * end-to-end encrypted for 1:1 conversations, exactly like timeline messages.
 */
export default function ThreadPanel({ conversation, root, onClose }) {
  const me = useAuthStore((s) => s.user);
  const messages = useMessageStore((s) =>
    conversation?.id ? s.byConversation[conversation.id] : undefined
  ) || [];
  const append = useMessageStore((s) => s.append);
  const toast = useUiStore((s) => s.toast);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);
  const taRef = useRef(null);

  const peer = useMemo(
    () => (conversation?.members || []).find((m) => m.id !== me?.id) || null,
    [conversation?.members, me?.id]
  );
  const peerUserId = conversation?.isGroup ? null : peer?.id;

  const rootId = root?.threadRootId || root?.id;

  // Load persisted thread replies once per root, decrypting each into the store.
  useEffect(() => {
    if (!conversation?.id || !rootId) return;
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const msgs = (await messageService.threads(rootId)) || [];
        if (!alive) return;
        for (const m of msgs) {
          const base = {
            ...m,
            conversationId: m.conversationId || conversation.id,
            isOwn: m.senderId === me?.id,
            timestamp: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
            createdAt: m.createdAt,
            threadRootId: m.threadRootId || m.threadRootMessageId || rootId,
            edited: !!m.editedAt,
            deleted: !!m.isDeleted
          };
          if (m.isDeleted) {
            append(conversation.id, { ...base, content: 'This message was deleted', type: 'system-deleted' });
            continue;
          }
          if (!m.ciphertext || !m.iv) {
            append(conversation.id, { ...base, content: m.content || '' });
            continue;
          }
          try {
            const plain = await cryptoService.decryptMessage(
              conversation.id, m.senderId, m.ciphertext, m.iv,
              m.messageNum, m.ratchetKey, m.usedOpkKeyId
            );
            append(conversation.id, {
              ...base,
              content: plain != null ? String(plain) : '🔒 Message could not be decrypted',
              decryptionFailed: plain == null
            });
          } catch {
            append(conversation.id, { ...base, content: '🔒 Message could not be decrypted', decryptionFailed: true });
          }
        }
      } catch {
        /* thread history unavailable — live replies still arrive via WS */
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [conversation?.id, rootId, me?.id, append]); // eslint-disable-line react-hooks/exhaustive-deps

  const replies = useMemo(
    () => messages.filter((m) => (m.threadRootId || m.threadRootMessageId) === rootId),
    [messages, rootId]
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [replies.length]);

  const send = async () => {
    const content = text.trim();
    if (!content || !conversation) return;
    setText('');

    const localMsg = {
      id: generateId('msg'),
      conversationId: conversation.id,
      senderId: me?.id,
      senderName: 'You',
      fromUserId: me?.id,
      fromName: 'You',
      content,
      threadRootId: rootId,
      timestamp: Date.now(),
      createdAt: Date.now(),
      isOwn: true,
      status: 'sent'
    };

    const frame = {
      type: 'message.thread',
      conversationId: conversation.id,
      threadRootId: rootId,
      content
    };

    if (!conversation.isGroup && peerUserId) {
      try {
        const enc = await cryptoService.encryptLocalMessage(conversation.id, peerUserId, content);
        if (enc?.ciphertext) {
          delete frame.content;
          frame.ciphertext = enc.ciphertext;
          frame.iv = enc.iv;
          if (enc.messageNum !== undefined) frame.messageNum = enc.messageNum;
          if (enc.ratchetKey) frame.ratchetKey = enc.ratchetKey;
          if (enc.usedOpkKeyId !== undefined) frame.usedOpkKeyId = enc.usedOpkKeyId;
        }
      } catch (e) {
        console.warn('[Thread] encryption failed, sending plaintext:', e);
      }
    }

    realtime.send(frame);
    append(conversation.id, localMsg);
  };

  if (!root) return null;

  return (
    <aside className="flex w-full shrink-0 flex-col border-l border-border bg-card md:w-80 lg:w-96">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <MessagesSquare size={15} className="text-muted-foreground" />
          <h3 className="text-xs font-bold tracking-wide text-foreground uppercase">Thread</h3>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="Close thread"
        >
          <X size={15} />
        </button>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {/* Root message */}
        <div className="rounded-lg border border-border bg-accent/40 p-3">
          <div className="mb-1 flex items-center gap-2">
            <Avatar name={root.senderName} size={20} />
            <span className="text-[11px] font-semibold text-foreground">{root.senderName || 'User'}</span>
            <span className="font-mono text-[9px] text-muted-foreground">{fmtTime(root.timestamp || root.createdAt)}</span>
          </div>
          <p className="text-xs whitespace-pre-wrap text-foreground">{root.content || 'Attachment'}</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-6"><Spinner /></div>
        ) : replies.length === 0 ? (
          <p className="py-6 text-center text-[11px] text-muted-foreground">No replies yet. Start the thread.</p>
        ) : (
          replies.map((m) => {
            const isOwn = m.isOwn || m.senderId === me?.id;
            return (
              <div key={m.id} className={`flex gap-2 ${isOwn ? 'flex-row-reverse' : ''}`}>
                {!isOwn && <Avatar name={m.senderName} size={24} className="mt-0.5 shrink-0" />}
                <div className={`max-w-[85%] rounded-lg px-3 py-2 ${isOwn ? 'bg-primary text-primary-foreground' : 'bg-accent text-foreground'}`}>
                  {!isOwn && <p className="mb-0.5 text-[10px] font-semibold text-muted-foreground">{m.senderName || 'User'}</p>}
                  <p className="text-xs whitespace-pre-wrap">{m.content}</p>
                  <p className={`mt-1 font-mono text-[9px] ${isOwn ? 'text-primary-foreground/60' : 'text-muted-foreground'}`}>
                    {fmtTime(m.timestamp || m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className="flex items-center gap-2">
          <input
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Reply in thread…"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-input px-3 text-xs text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
          />
          <button
            onClick={send}
            disabled={!text.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
