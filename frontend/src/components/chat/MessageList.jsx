import { useEffect, useMemo, useRef } from 'react';
import { useMessageStore } from '../../store/messageStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { conversationService } from '../../services/conversation.service.js';
import { cryptoService } from '../../services/crypto.service.js';
import MessageBubble from './MessageBubble.jsx';
import TypingIndicator from './TypingIndicator.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import Spinner from '../ui/Spinner.jsx';

export default function MessageList({ conversation }) {
  const me = useAuthStore((s) => s.user);
  // Selector must return a stable reference (store array or undefined) — a fresh
  // `[]` here would trigger an infinite render loop under React StrictMode.
  const messages = useMessageStore((s) =>
    conversation?.id ? s.byConversation[conversation.id] : undefined
  ) || [];
  const loaded = useMessageStore((s) => (conversation?.id ? s.loaded[conversation.id] : undefined));
  const setMessages = useMessageStore((s) => s.setMessages);
  const typing = useUiStore((s) => s.typing[conversation?.id]);
  const scrollRef = useRef(null);

  // Load history + decrypt stored messages when the conversation changes
  useEffect(() => {
    if (!conversation) return;
    let alive = true;
    (async () => {
      const msgs = (await conversationService.messages(conversation.id, { limit: 50 })) || [];
      if (!alive) return;
      const decrypted = await Promise.all(
        msgs.map(async (m) => {
          if (!m.ciphertext || !m.iv) return { ...m, content: m.content || '' };
          try {
            const plain = await cryptoService.decryptMessage(
              conversation.id,
              m.senderId || m.fromUserId,
              m.ciphertext,
              m.iv
            );
            return {
              ...m,
              content: plain !== null && plain !== undefined ? String(plain) : '🔒 Message could not be decrypted',
              decryptionFailed: plain === null || plain === undefined
            };
          } catch {
            return { ...m, content: '🔒 Message could not be decrypted', decryptionFailed: true };
          }
        })
      );
      setMessages(conversation.id, decrypted);
    })();
    return () => {
      alive = false;
    };
  }, [conversation?.id, setMessages]);

  // Auto-scroll to bottom on new messages / typing
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, typing?.names?.length]);

  const peers = useMemo(() => {
    const map = {};
    (conversation?.members || []).forEach((m) => {
      map[m.id] = { name: m.displayName || m.name || 'User', avatar: m.avatarUrl };
    });
    return map;
  }, [conversation?.members]);

  const convTitle =
    conversation?.name ||
    (conversation?.members || []).find((m) => m.id !== me?.id)?.displayName ||
    (conversation?.members || []).find((m) => m.id !== me?.id)?.name ||
    'them';

  if (!conversation) {
    return (
      <EmptyState
        icon="💬"
        title="Select a conversation"
        description="Choose a chat from the sidebar or search for someone to start a new one."
      />
    );
  }

  if (messages.length === 0) {
    if (!loaded) {
      return (
        <div className="flex h-full flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <Spinner />
            <p className="text-sm text-zinc-500">Loading messages…</p>
          </div>
        </div>
      );
    }
    return (
      <EmptyState
        icon="👋"
        title={conversation.isGroup ? 'No messages yet' : `Say hi to ${convTitle}`}
        description="Messages you send will appear here, end-to-end encrypted."
      />
    );
  }

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto py-3">
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const isOwn = m.isOwn || (me && m.senderId === me.id);
        const showAvatar = !prev || prev.senderId !== m.senderId || prev.type === 'system';
        const peer = peers[m.senderId] || {};
        return (
          <MessageBubble
            key={m.id}
            message={m}
            isOwn={isOwn}
            showAvatar={showAvatar}
            senderName={m.senderName || peer.name || 'User'}
            avatarUrl={peer.avatar}
          />
        );
      })}
      <TypingIndicator names={typing?.names} />
    </div>
  );
}
