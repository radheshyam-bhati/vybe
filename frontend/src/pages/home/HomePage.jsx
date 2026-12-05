import { useEffect, useRef, useState } from 'react';
import { useConversationStore } from '../../store/conversationStore.js';
import { useFriendStore } from '../../store/friendStore.js';
import ConversationList from '../../components/sidebar/ConversationList.jsx';
import ContactList from '../../components/sidebar/ContactList.jsx';
import ChatWindow from '../../components/chat/ChatWindow.jsx';
import { useUiStore } from '../../store/uiStore.js';

export default function HomePage() {
  const loadConversations = useConversationStore((s) => s.load);
  const loadFriends = useFriendStore((s) => s.load);
  const toast = useUiStore((s) => s.toast);
  const [tab, setTab] = useState('chats');
  const toastedEmpty = useRef(false);

  useEffect(() => {
    loadConversations().then((list) => {
      if (!list?.length && !toastedEmpty.current) {
        toastedEmpty.current = true;
        toast('No conversations yet — search for people to start chatting');
      }
    });
    loadFriends();
  }, [loadConversations, loadFriends, toast]);

  return (
    <div className="flex h-full">
      {/* Conversation sidebar */}
      <div className="hidden w-80 shrink-0 flex-col border-r border-white/10 bg-zinc-900 md:flex lg:w-96">
        <div className="flex shrink-0 border-b border-white/10">
          {[
            { id: 'chats', label: 'Chats' },
            { id: 'contacts', label: 'Contacts' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 border-b-2 py-3 text-sm font-semibold transition-colors ${
                tab === t.id
                  ? 'border-brand-500 text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'chats' ? <ConversationList /> : <ContactList />}
      </div>

      {/* Chat area */}
      <div className="min-w-0 flex-1">
        <ChatWindow />
      </div>
    </div>
  );
}
