import { wsService } from './websocket.js';
import { cryptoService } from './crypto.service.js';
import { conversationService } from './conversation.service.js';
import { useAuthStore } from '../store/authStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useMessageStore } from '../store/messageStore.js';
import { useFriendStore } from '../store/friendStore.js';
import { useNotificationStore } from '../store/notificationStore.js';
import { useUiStore } from '../store/uiStore.js';
import { useCallStore } from '../store/callStore.js';

let started = false;
let disposers = [];

function onMessage(data) {
  const state = useConversationStore.getState();
  const activeId = state.activeConversationId;
  const authUser = useAuthStore.getState().user;

  switch (data.type) {
    case 'connected': {
      // Merge only known profile fields — never spread the whole frame (it
      // carries type/userId/onlineUsers etc. that would pollute the user).
      const user = useAuthStore.getState().user || {};
      const patch = {};
      if (data.userId) patch.id = data.userId;
      if (data.displayName) patch.displayName = data.displayName;
      if (data.avatarUrl) patch.avatarUrl = data.avatarUrl;
      if (data.username) patch.username = data.username;
      useAuthStore.setState({ user: { ...user, ...patch } });
      cryptoService.initE2EE(data.userId || authUser?.id || user.id).catch((e) =>
        console.warn('[E2EE] init failed:', e)
      );
      useConversationStore.getState().load();
      useFriendStore.getState().load();
      useNotificationStore.getState().load();
      break;
    }

    case 'presence': {
      if (Array.isArray(data.onlineUsers)) {
        useConversationStore.getState().setOnlineUsers(data.onlineUsers);
      }
      break;
    }

    case 'message.receive': {
      const convId = data.conversationId;
      const msgId = data.id || `ws-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const msg = {
        id: msgId,
        conversationId: convId,
        fromUserId: data.fromUserId,
        fromName: data.fromName,
        senderId: data.fromUserId,
        senderName: data.fromName,
        timestamp: data.timestamp ? Number(data.timestamp) : Date.now(),
        createdAt: data.timestamp ? Number(data.timestamp) : Date.now(),
        isOwn: false,
        status: 'received'
      };

      // A peer can start a DM that we don't have loaded yet (our list was
      // fetched at login). bump() ignores unknown conversation ids, so fetch
      // the conversation and add it to the sidebar before bumping, otherwise
      // brand-new incoming DMs stay invisible until a reload.
      const ensureConversation = async (fallbackContent) => {
        // No conversation id → nothing to surface (e.g. legacy/offline frames).
        if (!convId) return;
        const known = useConversationStore
          .getState()
          .conversations.some((c) => c.id === convId);
        if (known) return;
        try {
          const conv = await conversationService.get(convId);
          if (conv && conv.id) useConversationStore.getState().upsert(conv);
        } catch {
          // Minimal placeholder so the thread still surfaces if the fetch fails.
          useConversationStore.getState().upsert({
            id: convId,
            isGroup: false,
            isDm: true,
            name: data.fromName,
            members: data.fromUserId
              ? [{ id: data.fromUserId, displayName: data.fromName || 'Unknown' }]
              : [],
            lastMessage: { id: msgId, content: fallbackContent }
          });
        }
      };

      const isFile = data.msgType === 'file' || !!data.fileId;

      const finish = (content, extra = {}) => {
        const full = {
          ...msg,
          content,
          ...(isFile
            ? {
                type: 'file',
                fileId: data.fileId,
                fileName: data.fileName,
                fileSize: data.fileSize,
                mimeType: data.mimeType,
                wrappedKey: data.wrappedKey,
                fileIv: data.fileIv
              }
            : {}),
          ...(data.replyToMessageId ? { replyToMessageId: data.replyToMessageId } : {}),
          ...extra
        };
        useMessageStore.getState().append(convId, full);
        ensureConversation(content).then(() => {
          if (convId === activeId) {
            useConversationStore.getState().bump(convId, { lastMessage: { id: msgId, content } });
          } else {
            const cur = useConversationStore
              .getState()
              .conversations.find((c) => c.id === convId);
            useConversationStore.getState().bump(convId, {
              lastMessage: { id: msgId, content },
              unreadCount: (cur?.unreadCount || 0) + 1
            });
            useNotificationStore.getState().incrementUnread();
          }
        });
      };

      if (data.ciphertext && data.iv) {
        cryptoService
          .decryptMessage(convId, data.fromUserId, data.ciphertext, data.iv, data.messageNum, data.ratchetKey, data.usedOpkKeyId)
          .then((plaintext) => {
            if (plaintext !== null && plaintext !== undefined) {
              finish(String(plaintext), { encrypted: false });
            } else {
              finish('🔒 Message could not be decrypted', { decryptionFailed: true });
            }
          })
          .catch((e) => {
            console.warn('[E2EE] decrypt error:', e);
            finish('🔒 Message could not be decrypted', { decryptionFailed: true });
          });
      } else {
        finish(data.content || '');
      }
      break;
    }

    case 'message.delivered': {
      // Conversation-level ack — no messageId is sent by the backend.
      if (data.conversationId) useMessageStore.getState().markOwnDelivered(data.conversationId);
      break;
    }

    case 'message.read': {
      // Backend sends readByUserId + conversationId (no messageId).
      if (data.conversationId) useMessageStore.getState().markOwnRead(data.conversationId);
      break;
    }

    case 'message.system': {
      useMessageStore.getState().append(data.conversationId, {
        id: `sys-${Date.now()}`,
        conversationId: data.conversationId,
        type: 'system',
        content: data.content,
        timestamp: data.timestamp ? Number(data.timestamp) : Date.now(),
        createdAt: data.timestamp ? Number(data.timestamp) : Date.now(),
        isOwn: false
      });
      break;
    }

    case 'typing': {
      const convId = data.conversationId;
      if (convId) {
        useUiStore.getState().setTyping(convId, data.fromName || data.fromUserId, !!data.isTyping);
      }
      break;
    }

    case 'call.incoming': {
      useCallStore.getState().setIncoming({
        callId: data.callId,
        conversationId: data.conversationId,
        fromUserId: data.fromUserId,
        fromName: data.fromName,
        withVideo: !!data.withVideo,
        callType: data.callType || (data.withVideo ? 'video' : 'audio'),
        type: 'call'
      });
      break;
    }

    case 'call.ended': {
      const st = useCallStore.getState();
      if (st.incoming?.callId === data.callId) {
        useCallStore.getState().clearIncoming();
      }
      if (st.activeCall?.callId === data.callId) {
        useUiStore.getState().toast('Call ended', 'info');
        useCallStore.getState().endCall();
      }
      break;
    }

    case 'friend_request.notify': {
      // A peer sent/cancelled a friend request — refresh lists and notify.
      useFriendStore.getState().load();
      if (data.action === 'sent' || data.action === 'created') {
        useUiStore.getState().toast(`Friend request from ${data.fromName || 'someone'}`, 'info');
      }
      break;
    }

    case 'message.reaction': {
      const convId = data.conversationId;
      const msgId = data.messageId;
      if (!convId || !msgId) break;
      // One reaction per user per message — replace that user's reaction set.
      const store = useMessageStore.getState();
      const msgs = store.byConversation[convId] || [];
      const target = msgs.find((m) => m.id === msgId);
      if (target) {
        const reactions = (Array.isArray(target.reactions) ? target.reactions : [])
          .filter((r) => r.userId !== data.fromUserId);
        if (data.reaction) {
          reactions.push({ emoji: data.reaction, userId: data.fromUserId, userName: data.fromName });
        }
        store.update(convId, msgId, { reactions });
      }
      break;
    }

    case 'message.edited': {
      const convId = data.conversationId;
      const msgId = data.messageId;
      if (!convId || !msgId) break;
      const store = useMessageStore.getState();
      const msgs = store.byConversation[convId] || [];
      if (!msgs.some((m) => m.id === msgId)) break;
      const apply = (content) =>
        store.update(convId, msgId, {
          content: content != null ? String(content) : '🔒 Message could not be decrypted',
          edited: true,
          decryptionFailed: content == null
        });
      if (data.ciphertext && data.iv) {
        cryptoService
          .decryptMessage(convId, data.senderId, data.ciphertext, data.iv, data.messageNum, data.ratchetKey, data.usedOpkKeyId)
          .then(apply)
          .catch(() => apply(null));
      } else if (data.content != null) {
        apply(data.content);
      } else {
        store.update(convId, msgId, { edited: true });
      }
      break;
    }

    case 'message.deleted': {
      const convId = data.conversationId;
      const msgId = data.messageId;
      if (!convId || !msgId) break;
      useMessageStore.getState().update(convId, msgId, {
        content: 'This message was deleted',
        type: 'system-deleted',
        deleted: true
      });
      break;
    }

    case 'message.thread': {
      // Thread replies arrive as regular messages flagged with a root id.
      const convId = data.conversationId;
      if (!convId) break;
      const msg = {
        id: data.id || `thread-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        conversationId: convId,
        senderId: data.fromUserId,
        senderName: data.fromName,
        threadRootId: data.threadRootId,
        timestamp: data.timestamp ? Number(data.timestamp) : Date.now(),
        createdAt: data.timestamp ? Number(data.timestamp) : Date.now(),
        isOwn: data.fromUserId === useAuthStore.getState().user?.id,
        status: 'received'
      };
      if (data.ciphertext && data.iv) {
        cryptoService
          .decryptMessage(convId, data.fromUserId, data.ciphertext, data.iv, data.messageNum, data.ratchetKey, data.usedOpkKeyId)
          .then((plain) => {
            useMessageStore.getState().append(convId, {
              ...msg,
              content: plain != null ? String(plain) : '🔒 Message could not be decrypted'
            });
          })
          .catch(() => {
            useMessageStore.getState().append(convId, { ...msg, content: '🔒 Message could not be decrypted' });
          });
      } else {
        useMessageStore.getState().append(convId, { ...msg, content: data.content || '' });
      }
      break;
    }

    case 'meeting_ended': {
      useUiStore.getState().toast('The meeting has ended', 'info');
      const st = useCallStore.getState();
      if (st.activeCall?.type === 'meeting') {
        useCallStore.getState().endCall();
      }
      break;
    }

    case 'group.key_distribution': {
      // Group E2EE key material — pass to the crypto layer if it supports it.
      if (typeof cryptoService.handleGroupKey === 'function') {
        cryptoService.handleGroupKey(data).catch(() => {});
      }
      break;
    }

    default:
      break;
  }
}

export const realtime = {
  start() {
    if (started) return;
    started = true;
    disposers = [
      wsService.on('open', () => useUiStore.getState().setConnected(true)),
      wsService.on('close', () => useUiStore.getState().setConnected(false)),
      wsService.on('message', onMessage)
    ];
    wsService.connect('/ws/chat');
  },

  stop() {
    disposers.forEach((d) => d());
    disposers = [];
    wsService.disconnect();
    started = false;
  },

  send(data) {
    wsService.send(data);
  },

  sendMessage(payload) {
    wsService.sendMessage(payload);
  },

  sendTyping(receiverId, conversationId, isTyping) {
    wsService.sendTyping(receiverId, conversationId, isTyping);
  },

  isConnected() {
    return wsService.isConnected();
  }
};

export default realtime;
