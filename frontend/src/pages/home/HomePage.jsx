import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Users, Lock, Settings, UserPlus } from 'lucide-react';
import { useConversationStore, activeConversation } from '../../store/conversationStore.js';
import { useFriendStore } from '../../store/friendStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { conversationService } from '../../services/conversation.service.js';
import { callService } from '../../services/call.service.js';
import { mediaService } from '../../services/media.service.js';
import { useCallStore } from '../../store/callStore.js';
import Avatar from '../../components/ui/Avatar.jsx';
import ConversationList from '../../components/sidebar/ConversationList.jsx';
import ContactList from '../../components/sidebar/ContactList.jsx';
import CreateGroupDialog from '../../components/sidebar/CreateGroupDialog.jsx';
import InvitePeopleModal from '../../components/sidebar/InvitePeopleModal.jsx';
import ChatWindow from '../../components/chat/ChatWindow.jsx';
import ContextPanel from '../../components/chat/ContextPanel.jsx';

const TABS = [
  { id: 'hub', label: 'Direct Hub' },
  { id: 'groups', label: 'Groups' },
  { id: 'requests', label: 'Requests' }
];

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setMatches(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return matches;
}

export default function HomePage() {
  const me = useAuthStore((s) => s.user);
  const loadConversations = useConversationStore((s) => s.load);
  const loadFriends = useFriendStore((s) => s.load);
  const incoming = useFriendStore((s) => s.incoming);
  const outgoing = useFriendStore((s) => s.outgoing);
  const friends = useFriendStore((s) => s.friends);
  const toast = useUiStore((s) => s.toast);
  const hasActive = useConversationStore((s) => !!s.activeConversationId);
  const [tab, setTab] = useState('hub');
  const [showGroupDialog, setShowGroupDialog] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const toastedEmpty = useRef(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const contextOpen = useUiStore((s) => s.contextPanelOpen);
  const setContextOpen = useUiStore((s) => s.setContextPanelOpen);
  const activeConv = useConversationStore(activeConversation);

  useEffect(() => {
    loadConversations().then((list) => {
      if (!list?.length && !toastedEmpty.current) {
        toastedEmpty.current = true;
        toast('No conversations yet — search for people to start chatting');
      }
    });
    loadFriends();
  }, [loadConversations, loadFriends, toast]);

  const requestCount = (incoming?.length || 0) + (outgoing?.length || 0);
  const onlineFriends = (friends || []).filter((f) => f.online);

  const startCallWith = async (friend, callType = 'video') => {
    try {
      const userId = friend.id || friend.userId || friend.friendId;
      const conv = await conversationService.create(userId);
      useConversationStore.getState().upsert(conv);
      useConversationStore.getState().setActive(conv.id);
      const res = await callService.invite(conv.id, callType);
      const call = res?.data || res;
      await mediaService.joinCall(call.id, { withVideo: callType === 'video' });
      const name = friend.displayName || friend.username || friend.name || 'Contact';
      useCallStore.getState().startCall({
        callId: call.id,
        type: callType === 'video' ? 'video' : 'audio',
        direction: 'outgoing',
        peerId: userId,
        peerName: name,
        joined: true,
      });
    } catch (e) {
      toast(e.message || 'Could not start the call', 'error');
    }
  };

  // Mobile: show chat full-screen when a conversation is active.
  const showListOnMobile = !hasActive;

  return (
    <div className="flex h-full w-full">
      {/* Middle Pane: Conversation Hub & Active Contacts */}
      <section
        className={`w-full shrink-0 flex-col border-r border-border bg-secondary md:w-88 lg:w-96 md:flex ${
          showListOnMobile ? 'flex' : 'hidden'
        }`}
      >
        {/* Workspace Header */}
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <h1 className="font-heading text-lg font-bold tracking-tight">Vybe Chat</h1>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Lock size={10} className="text-emerald-500" /> E2E Encrypted
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowInviteModal(true)}
              className="flex h-8 items-center gap-1 rounded-lg bg-primary/15 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/25"
              title="Find or invite people"
            >
              <UserPlus size={14} />
              <span className="hidden sm:inline">Invite</span>
            </button>
            <button
              onClick={() => setShowGroupDialog(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-foreground transition-colors hover:text-primary"
              title="New group"
            >
              <Users size={16} />
            </button>
            <button
              onClick={() => setShowInviteModal(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-foreground transition-colors hover:text-primary"
              title="New chat"
            >
              <Plus size={18} />
            </button>
          </div>
        </div>

        {/* Navigation Sub-Tabs */}
        <div className="flex gap-1 border-b border-border/50 px-3 pb-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/40 hover:text-foreground'
              }`}
            >
              {t.label}
              {t.id === 'requests' && requestCount > 0 && (
                <span className="ml-1 rounded bg-primary px-1 py-0.5 text-[10px] text-primary-foreground">
                  {requestCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Lists */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'hub' && <ConversationList filter="all" showOnlineContacts={onlineFriends} onCallFriend={startCallWith} />}
          {tab === 'groups' && <ConversationList filter="groups" />}
          {tab === 'requests' && <ContactList />}
        </div>

        {/* Connected User Profile Footer */}
        <div className="flex items-center justify-between border-t border-border bg-accent/30 p-3">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={me?.displayName} src={me?.avatarUrl} size={32} />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">{me?.displayName}</p>
              <p className="truncate text-[10px] text-muted-foreground">@{me?.username}</p>
            </div>
          </div>
          <Link
            to="/settings"
            className="rounded p-1.5 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
            title="User Settings"
          >
            <Settings size={16} />
          </Link>
        </div>
      </section>

      {/* Right Main Pane: Active Chat Workspace */}
      <main className={`min-w-0 flex-1 flex-col overflow-hidden bg-background ${hasActive ? 'flex' : 'hidden md:flex'}`}>
        <ChatWindow onBack={() => useConversationStore.getState().setActive(null)} />
      </main>

      {/* Collapsible Context Sidebar (desktop only) */}
      {isDesktop && contextOpen && activeConv && (
        <ContextPanel onClose={() => setContextOpen(false)} />
      )}
      {isDesktop && !contextOpen && activeConv && (
        <button
          onClick={() => setContextOpen(true)}
          className="absolute top-20 right-0 z-10 rounded-l-lg border border-r-0 border-border bg-secondary px-1.5 py-3 text-muted-foreground transition-colors hover:text-foreground"
          title="Open session context"
        >
          <span className="text-[10px] font-bold tracking-widest [writing-mode:vertical-rl]">CONTEXT</span>
        </button>
      )}

      {showGroupDialog && <CreateGroupDialog onClose={() => setShowGroupDialog(false)} />}
      {showInviteModal && <InvitePeopleModal onClose={() => setShowInviteModal(false)} />}
    </div>
  );
}
