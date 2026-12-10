import { useState } from 'react';
import { useConversationStore, activeConversation } from '../../store/conversationStore.js';
import ChatHeader from './ChatHeader.jsx';
import MessageList from './MessageList.jsx';
import MessageInput from './MessageInput.jsx';
import MessageSearchBar from './MessageSearchBar.jsx';
import ThreadPanel from './ThreadPanel.jsx';

export default function ChatWindow({ onBack }) {
  const conversation = useConversationStore(activeConversation);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [threadRoot, setThreadRoot] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);

  // Reset transient composer state when switching conversations.
  const convId = conversation?.id;
  const [lastConv, setLastConv] = useState(convId);
  if (convId !== lastConv) {
    setLastConv(convId);
    setReplyTo(null);
    setEditing(null);
    setThreadRoot(null);
    setSearchOpen(false);
  }

  const handleReply = (m) => {
    if (m === null) {
      setReplyTo(null);
      return;
    }
    setReplyTo(m);
    setEditing(null);
  };

  const handleEdit = (m) => {
    setEditing(m);
    setReplyTo(null);
  };

  const handleOpenThread = (m) => {
    setThreadRoot((cur) => (cur?.id === m.id ? null : m));
  };

  if (!conversation) {
    return (
      <div className="flex h-full flex-col">
        <MessageList conversation={null} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0">
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <ChatHeader
          conversation={conversation}
          onBack={onBack}
          searchOpen={searchOpen}
          onToggleSearch={() => setSearchOpen((v) => !v)}
        />
        {searchOpen && (
          <MessageSearchBar conversation={conversation} onClose={() => setSearchOpen(false)} />
        )}
        <MessageList
          conversation={conversation}
          replyTo={replyTo}
          onReply={handleReply}
          onEdit={handleEdit}
          onOpenThread={handleOpenThread}
        />
        <MessageInput
          conversation={conversation}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          editing={editing}
          onDoneEditing={() => setEditing(null)}
        />
      </div>
      {threadRoot && (
        <ThreadPanel
          conversation={conversation}
          root={threadRoot}
          onClose={() => setThreadRoot(null)}
        />
      )}
    </div>
  );
}
