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

      const finish = (content, extra = {}) => {
        const full = { ...msg, content, ...extra };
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
      useMessageStore.getState().update(data.conversationId, data.messageId, { status: 'delivered' });
      break;
    }

    case 'message.read': {
      useMessageStore.getState().update(data.conversationId, data.messageId, { status: 'read' });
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
