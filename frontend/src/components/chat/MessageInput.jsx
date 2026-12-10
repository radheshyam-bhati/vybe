import { useEffect, useRef, useState } from 'react';
import { Smile, Send, Paperclip, X, Pencil } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useMessageStore } from '../../store/messageStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { cryptoService } from '../../services/crypto.service.js';
import { realtime } from '../../services/realtime.js';
import { attachmentService } from '../../services/attachment.service.js';
import { messageService } from '../../services/message.service.js';
import { generateId } from '../../utils/helpers.js';

const EMOJIS = ['😀', '😂', '🥰', '😎', '🤔', '👍', '👎', '🙏', '🔥', '🎉', '❤️', '✅', '⚡', '🚀', '💯', '👀'];

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MessageInput({ conversation, replyTo, onCancelReply, editing, onDoneEditing }) {
  const me = useAuthStore((s) => s.user);
  const append = useMessageStore((s) => s.append);
  const update = useMessageStore((s) => s.update);
  const toast = useUiStore((s) => s.toast);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [uploading, setUploading] = useState(false);
  const taRef = useRef(null);
  const fileRef = useRef(null);
  const typingTimer = useRef(null);
  const typingStopTimer = useRef(null);

  const isEditing = !!editing;

  // Prefill when entering edit mode; focus the field.
  useEffect(() => {
    if (editing) {
      setText(editing.content || '');
      setTimeout(() => taRef.current?.focus(), 30);
    }
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!conversation) return null;

  const other = (conversation.members || []).find((m) => m.id !== me?.id);
  const receiverId = conversation.isGroup ? undefined : other?.id;
  const peerUserId = conversation.isGroup ? null : other?.id;

  const notifyTyping = (isTyping) => {
    realtime.sendTyping(receiverId, conversation.id, isTyping);
  };

  const onChange = (e) => {
    setText(e.target.value);
    if (isEditing) return;
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => notifyTyping(true), 120);
    clearTimeout(typingStopTimer.current);
    typingStopTimer.current = setTimeout(() => notifyTyping(false), 2500);
  };

  const finishTyping = () => {
    clearTimeout(typingTimer.current);
    clearTimeout(typingStopTimer.current);
    notifyTyping(false);
  };

  const buildPayload = async (content) => {
    const payload = {
      conversationId: conversation.id,
      receiverId,
      content
    };
    if (replyTo?.id) payload.replyToMessageId = replyTo.id;

    if (!conversation.isGroup && peerUserId) {
      try {
        const enc = await cryptoService.encryptLocalMessage(conversation.id, peerUserId, content);
        if (enc && enc.ciphertext) {
          delete payload.content;
          payload.ciphertext = enc.ciphertext;
          payload.iv = enc.iv;
          if (enc.messageNum !== undefined) payload.messageNum = enc.messageNum;
          if (enc.ratchetKey) payload.ratchetKey = enc.ratchetKey;
          if (enc.usedOpkKeyId !== undefined) payload.usedOpkKeyId = enc.usedOpkKeyId;
        }
      } catch (e) {
        console.warn('[Chat] encryption failed, sending plaintext:', e);
      }
    }
    return payload;
  };

  const send = async () => {
    const content = text.trim();
    if (!content) return;
    setText('');
    setShowEmoji(false);
    finishTyping();

    if (isEditing) {
      try {
        const enc = await cryptoService.encryptLocalMessage(
          conversation.id,
          peerUserId || editing.senderId,
          content
        );
        const body = enc?.ciphertext
          ? {
              ciphertext: enc.ciphertext,
              iv: enc.iv,
              messageNum: enc.messageNum,
              ratchetKey: enc.ratchetKey,
              usedOpkKeyId: enc.usedOpkKeyId
            }
          : { ciphertext: content };
        await messageService.update(editing.id, body);
        update(conversation.id, editing.id, { content, edited: true });
        onDoneEditing?.();
      } catch (e) {
        toast(e.message || 'Edit failed', 'error');
        setText(content);
      }
      return;
    }

    const localMsg = {
      id: generateId('msg'),
      conversationId: conversation.id,
      senderId: me?.id,
      senderName: 'You',
      fromUserId: me?.id,
      fromName: 'You',
      content,
      replyToMessageId: replyTo?.id || null,
      timestamp: Date.now(),
      createdAt: Date.now(),
      isOwn: true,
      status: 'sent'
    };

    const payload = await buildPayload(content);
    realtime.sendMessage(payload);
    append(conversation.id, localMsg);
    onCancelReply?.();
  };

  const sendFile = async (file) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      let uploadFile = file;
      let wrappedKey;
      let fileIv;

      // E2EE: encrypt file contents for 1:1 conversations before upload.
      if (!conversation.isGroup && peerUserId) {
        const enc = await cryptoService.encryptFile(conversation.id, peerUserId, file);
        if (enc?.encryptedBlob) {
          uploadFile = new File([enc.encryptedBlob], file.name, { type: file.type });
          wrappedKey = enc.wrappedKey;
          fileIv = enc.fileIv;
        }
      }

      const att = await attachmentService.upload(uploadFile);
      const fileId = att?.id || att?.data?.id;
      if (!fileId) throw new Error('Upload failed');

      const payload = {
        conversationId: conversation.id,
        receiverId,
        msgType: 'file',
        fileId,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream'
      };
      if (wrappedKey) payload.wrappedKey = wrappedKey;
      if (fileIv) payload.fileIv = fileIv;
      if (replyTo?.id) payload.replyToMessageId = replyTo.id;
      realtime.sendMessage(payload);

      append(conversation.id, {
        id: generateId('msg'),
        conversationId: conversation.id,
        senderId: me?.id,
        senderName: 'You',
        fromUserId: me?.id,
        fromName: 'You',
        type: 'file',
        fileId,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        wrappedKey,
        fileIv,
        replyToMessageId: replyTo?.id || null,
        timestamp: Date.now(),
        createdAt: Date.now(),
        isOwn: true,
        status: 'sent',
        content: ''
      });
      onCancelReply?.();
      toast('File sent', 'success');
    } catch (e) {
      toast(e.message || 'Could not send file', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape' && (isEditing || replyTo)) {
      onDoneEditing?.();
      onCancelReply?.();
    }
  };

  const insertEmoji = (emoji) => {
    setText((t) => t + emoji);
    taRef.current?.focus();
  };

  const replyName = replyTo?.senderName || 'Message';

  return (
    <footer className="flex shrink-0 flex-col gap-2 border-t border-border bg-secondary/50 p-4">
      {/* Reply / Edit banner */}
      {(replyTo || isEditing) && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-accent px-3 py-2">
          <Pencil size={12} className="shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold tracking-wider text-primary uppercase">
              {isEditing ? 'Editing message' : `Replying to ${replyName}`}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {isEditing ? editing.content : replyTo?.content || 'Attachment'}
            </p>
          </div>
          <button
            onClick={() => {
              onDoneEditing?.();
              onCancelReply?.();
              setText('');
            }}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Quick Options Bar */}
      <div className="flex items-center justify-between px-2">
        <div className="relative flex items-center gap-3">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1 text-xs text-muted-foreground transition-all hover:text-foreground disabled:opacity-40"
            title="Send file"
          >
            <Paperclip size={14} />
            <span>{uploading ? 'Uploading…' : 'Attach'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={(e) => sendFile(e.target.files?.[0])}
          />
          <button
            onClick={() => setShowEmoji((v) => !v)}
            className="flex items-center gap-1 text-xs text-muted-foreground transition-all hover:text-foreground"
            title="Select Emoji"
          >
            <Smile size={14} />
            <span>Emoji</span>
          </button>
          {showEmoji && (
            <div className="absolute bottom-7 left-0 z-20 grid grid-cols-8 gap-1 rounded-lg border border-border bg-card p-2 shadow-xl">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => insertEmoji(e)}
                  className="flex h-8 w-8 items-center justify-center rounded text-base transition-colors hover:bg-accent"
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">
          {conversation.isGroup ? 'Group chat' : 'E2EE Secured'}
        </span>
      </div>

      {/* Input Field */}
      <div className="relative flex items-center">
        <textarea
          ref={taRef}
          value={text}
          onChange={onChange}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={
            isEditing
              ? 'Edit your message…'
              : replyTo
                ? `Reply to ${replyName}…`
                : conversation.isGroup
                  ? 'Message the group…'
                  : 'Type a secure message…'
          }
          className="max-h-32 min-h-12 w-full resize-none rounded-lg border border-border bg-input py-3 pr-12 pl-4 text-xs text-foreground transition-all placeholder:text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
        />
        <button
          onClick={send}
          disabled={!text.trim()}
          className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground transition-all hover:opacity-90 disabled:opacity-40"
          title={isEditing ? 'Save edit (Enter)' : 'Send (Enter)'}
        >
          <Send size={14} />
        </button>
      </div>
    </footer>
  );
}
