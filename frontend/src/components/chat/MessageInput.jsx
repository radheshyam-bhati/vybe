import { useRef, useState } from 'react';
import { useAuthStore } from '../../store/authStore.js';
import { useMessageStore } from '../../store/messageStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { cryptoService } from '../../services/crypto.service.js';
import { realtime } from '../../services/realtime.js';
import { generateId } from '../../utils/helpers.js';

export default function MessageInput({ conversation }) {
  const me = useAuthStore((s) => s.user);
  const append = useMessageStore((s) => s.append);
  const [text, setText] = useState('');
  const taRef = useRef(null);
  const typingTimer = useRef(null);
  const typingStopTimer = useRef(null);

  if (!conversation) return null;

  const other = (conversation.members || []).find((m) => m.id !== me?.id);
  const receiverId = conversation.isGroup ? undefined : other?.id;

  const notifyTyping = (isTyping) => {
    realtime.sendTyping(receiverId, conversation.id, isTyping);
  };

  const onChange = (e) => {
    setText(e.target.value);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => notifyTyping(true), 120);
    // Stop-typing notification: tracked so a later clear doesn't fire stale
    // notifyTyping(false) events when the user keeps typing.
    clearTimeout(typingStopTimer.current);
    typingStopTimer.current = setTimeout(() => notifyTyping(false), 2500);
  };

  const send = async () => {
    const content = text.trim();
    if (!content) return;
    setText('');
    clearTimeout(typingTimer.current);
    clearTimeout(typingStopTimer.current);
    notifyTyping(false);

    const localMsg = {
      id: generateId('msg'),
      conversationId: conversation.id,
      senderId: me?.id,
      senderName: 'You',
      fromUserId: me?.id,
      fromName: 'You',
      content,
      timestamp: Date.now(),
      createdAt: Date.now(),
      isOwn: true,
      status: 'sent'
    };

    if (!conversation.isGroup && receiverId) {
      try {
        const enc = await cryptoService.encryptLocalMessage(conversation.id, receiverId, content);
        if (enc && enc.ciphertext) {
          const payload = {
            conversationId: conversation.id,
            receiverId,
            ciphertext: enc.ciphertext,
            iv: enc.iv
          };
          if (enc.messageNum !== undefined) payload.messageNum = enc.messageNum;
          if (enc.ratchetKey) payload.ratchetKey = enc.ratchetKey;
          if (enc.usedOpkKeyId !== undefined) payload.usedOpkKeyId = enc.usedOpkKeyId;
          realtime.sendMessage(payload);
          append(conversation.id, { ...localMsg, encrypted: true });
          return;
        }
      } catch (e) {
        console.warn('[Chat] encryption failed, sending plaintext:', e);
      }
    }

    realtime.sendMessage({ conversationId: conversation.id, receiverId, content });
    append(conversation.id, localMsg);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="shrink-0 border-t border-white/10 bg-zinc-900 p-3">
      <div className="flex items-end gap-2">
        <div className="relative flex-1">
          <textarea
            ref={taRef}
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={conversation.isGroup ? 'Message the group…' : 'Type a message…'}
            className="max-h-32 min-h-11 w-full resize-none rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-brand-500/60 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
          />
        </div>
        <button
          onClick={send}
          disabled={!text.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-950/40 transition-all hover:bg-brand-500 active:scale-95 disabled:opacity-40"
          title="Send (Enter)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 2 11 13" />
            <path d="M22 2 15 22l-4-9-9-4 20-7z" />
          </svg>
        </button>
      </div>
      {!conversation.isGroup && (
        <p className="mt-1.5 px-1 text-[10px] text-zinc-600">🔒 End-to-end encrypted</p>
      )}
    </div>
  );
}
