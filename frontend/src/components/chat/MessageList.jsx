import { useEffect, useMemo, useRef, useState } from 'react';
import { useMessageStore } from '../../store/messageStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { conversationService } from '../../services/conversation.service.js';
import { cryptoService } from '../../services/crypto.service.js';
import { realtime } from '../../services/realtime.js';
import MessageBubble from './MessageBubble.jsx';
import MessageContextMenu from './MessageContextMenu.jsx';
import TypingIndicator from './TypingIndicator.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import Spinner from '../ui/Spinner.jsx';
import { MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';
import { messageService } from '../../services/message.service.js';
import { reportService } from '../../services/report.service.js';

function normalizeReactions(list) {
  return (list || []).map((r) => ({
    emoji: r.emoji || r.reaction,
    userId: r.userId,
    userName: r.userName || 'User'
  }));
}

export default function MessageList({ conversation, onReply, onEdit, onOpenThread, replyTo }) {
  const me = useAuthStore((s) => s.user);
  // Selector must return a stable reference (store array or undefined) — a fresh
  // `[]` here would trigger an infinite render loop under React StrictMode.
  const messages = useMessageStore((s) =>
    conversation?.id ? s.byConversation[conversation.id] : undefined
  ) || [];
  const loaded = useMessageStore((s) => (conversation?.id ? s.loaded[conversation.id] : undefined));
  const setMessages = useMessageStore((s) => s.setMessages);
  const append = useMessageStore((s) => s.append);
  const update = useMessageStore((s) => s.update);
  const remove = useMessageStore((s) => s.remove);
  const typing = useUiStore((s) => s.typing[conversation?.id]);
  const toast = useUiStore((s) => s.toast);
  const scrollRef = useRef(null);
  const [menu, setMenu] = useState(null); // {x, y, message}

  const peer = useMemo(() => {
    return (conversation?.members || []).find((m) => m.id !== me?.id) || null;
  }, [conversation?.members, me?.id]);

  // Load history + decrypt stored messages when the conversation changes
  useEffect(() => {
    if (!conversation) return;
    let alive = true;
    (async () => {
      const msgs = (await conversationService.messages(conversation.id, { limit: 50 })) || [];
      if (!alive) return;
      const decrypted = await Promise.all(
        msgs.map(async (m) => {
          const base = {
            ...m,
            id: m.id,
            conversationId: m.conversationId || conversation.id,
            senderId: m.senderId,
            senderName: m.senderName,
            isOwn: m.senderId === me?.id,
            timestamp: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
            createdAt: m.createdAt,
            edited: !!m.editedAt,
            deleted: !!m.isDeleted,
            threadRootId: m.threadRootId || m.threadRootMessageId || null,
            reactions: normalizeReactions(m.reactions)
          };
          if (m.isDeleted) {
            return { ...base, content: 'This message was deleted', type: 'system-deleted' };
          }
          if (m.file || m.fileId || m.messageType === 'file') {
            return {
              ...base,
              type: 'file',
              fileId: m.fileId,
              fileName: m.fileName,
              fileSize: m.fileSize,
              mimeType: m.mimeType,
              wrappedKey: m.wrappedKey,
              fileIv: m.fileIv,
              content: ''
            };
          }
          if (!m.ciphertext || !m.iv) {
            return { ...base, content: m.content || '' };
          }
          try {
            const plain = await cryptoService.decryptMessage(
              conversation.id,
              m.senderId,
              m.ciphertext,
              m.iv,
              m.messageNum,
              m.ratchetKey,
              m.usedOpkKeyId
            );
            return {
              ...base,
              content: plain !== null && plain !== undefined ? String(plain) : '🔒 Message could not be decrypted',
              decryptionFailed: plain === null || plain === undefined
            };
          } catch {
            return { ...base, content: '🔒 Message could not be decrypted', decryptionFailed: true };
          }
        })
      );
      setMessages(conversation.id, decrypted);
    })();
    return () => {
      alive = false;
    };
  }, [conversation?.id, me?.id, setMessages]);

  // Thread replies live in the thread panel, not the main timeline.
  const timeline = useMemo(
    () => messages.filter((m) => !m.threadRootId && !m.threadRootMessageId),
    [messages]
  );

  // Auto-scroll to bottom on new messages / typing
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [timeline.length, typing?.names?.length]);

  // Send read receipts for incoming messages while this conversation is open.
  const receiptSentRef = useRef(new Set());
  useEffect(() => {
    if (!conversation?.id) return;
    const senders = new Set();
    for (const m of messages) {
      const isOwn = m.isOwn || m.senderId === me?.id;
      if (!isOwn && m.senderId && m.status !== 'read') senders.add(m.senderId);
    }
    for (const sid of senders) {
      const key = `${conversation.id}:${sid}`;
      if (receiptSentRef.current.has(key)) continue;
      receiptSentRef.current.add(key);
      realtime.send({ type: 'message.read', senderId: sid, conversationId: conversation.id });
    }
  }, [conversation?.id, messages, me?.id]);

  const byId = useMemo(() => {
    const map = {};
    messages.forEach((m) => (map[m.id] = m));
    return map;
  }, [messages]);

  const convTitle =
    conversation?.name ||
    peer?.displayName ||
    peer?.name ||
    'them';

  const handleContextAction = async (action, emoji) => {
    const m = menu?.message;
    if (!m || !conversation) return;
    switch (action) {
      case 'reply':
        onReply?.(m);
        break;
      case 'thread':
        onOpenThread?.(m);
        break;
      case 'react': {
        // Toggle own reaction via REST; realtime fan-out handled server-side.
        const mine = (m.reactions || []).find((r) => r.userId === me?.id && r.emoji === emoji);
        try {
          if (mine) await messageService.unreact(m.id);
          else await messageService.react(m.id, emoji);
          // Optimistic local update (server also broadcasts to others).
          const reactions = [...(m.reactions || [])];
          const idx = reactions.findIndex((r) => r.userId === me?.id && r.emoji === emoji);
          if (idx >= 0) reactions.splice(idx, 1);
          else reactions.push({ emoji, userId: me?.id, userName: 'You' });
          update(conversation.id, m.id, { reactions });
        } catch (e) {
          toast(e.message || 'Reaction failed', 'error');
        }
        break;
      }
      case 'edit':
        onEdit?.(m);
        onReply?.(null);
        break;
      case 'delete':
        try {
          await messageService.delete(m.id);
          remove(conversation.id, m.id);
        } catch (e) {
          toast(e.message || 'Delete failed', 'error');
        }
        break;
      case 'report':
        try {
          await reportService.reportMessage({
            messageId: m.id,
            reason: 'Reported from chat',
            description: ''
          });
          toast('Message reported', 'success');
        } catch (e) {
          toast(e.message || 'Report failed', 'error');
        }
        break;
    }
  };

  const scrollToMessage = (id) => {
    const el = document.getElementById(`msg-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (!conversation) {
    return (
      <EmptyState
        icon={<MessageSquare className="h-6 w-6 text-muted-foreground" />}
        title="Select a conversation"
        description="Choose a chat from the sidebar or search for someone to start a new one."
      />
    );
  }

  if (timeline.length === 0) {
    if (!loaded) {
      return (
        <div className="flex h-full flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <Spinner />
            <p className="text-sm text-muted-foreground">Loading messages…</p>
          </div>
        </div>
      );
    }
    return (
      <EmptyState
        icon={<Sparkles className="h-6 w-6 text-primary" />}
        title={conversation.isGroup ? 'No messages yet' : `Say hi to ${convTitle}`}
        description="Messages you send will appear here, end-to-end encrypted."
      />
    );
  }

  return (
    <div
      ref={scrollRef}
      className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6"
      onContextMenu={(e) => {
        // Only open the menu when right-clicking a message bubble.
        const bubble = e.target.closest('[id^="msg-"]');
        if (!bubble) return;
        e.preventDefault();
        const id = bubble.id.replace('msg-', '');
        const m = byId[id];
        if (m) setMenu({ x: e.clientX, y: e.clientY, message: m });
      }}
    >
      {/* Session Started Indicator */}
      <div className="flex flex-col items-center justify-center space-y-2 py-4">
        <div className="flex items-center gap-1.5 rounded border border-border bg-muted/80 px-3 py-1 text-[11px] text-muted-foreground">
          <ShieldCheck size={14} className="text-emerald-500" />
          End-to-End Encrypted with Vybe Signal protocol
        </div>
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Today</span>
      </div>
      {timeline.map((m, i) => {
        const prev = timeline[i - 1];
        const isOwn = m.isOwn || (me && m.senderId === me.id);
        const showAvatar = !prev || prev.senderId !== m.senderId || prev.type === 'system';
        const p = m.replyToMessageId ? byId[m.replyToMessageId] : null;
        return (
          <MessageBubble
            key={m.id}
            message={m}
            isOwn={isOwn}
            showAvatar={showAvatar}
            senderName={m.senderName || peer?.displayName || 'User'}
            avatarUrl={isOwn ? me?.avatarUrl : peer?.avatarUrl}
            conversationId={conversation.id}
            peerUserId={peer?.id}
            replyTo={p ? { id: p.id, senderName: p.senderName || 'User', content: p.content || (p.fileName ? `📎 ${p.fileName}` : '') } : null}
            onReplyClick={scrollToMessage}
          />
        );
      })}
      <TypingIndicator names={typing?.names} />

      {menu && (
        <MessageContextMenu
          x={menu.x}
          y={menu.y}
          message={menu.message}
          isOwn={menu.message.senderId === me?.id || menu.message.isOwn}
          onClose={() => setMenu(null)}
          onAction={handleContextAction}
        />
      )}
    </div>
  );
}
