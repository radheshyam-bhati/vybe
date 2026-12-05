import { useConversationStore, activeConversation } from '../../store/conversationStore.js';
import ChatHeader from './ChatHeader.jsx';
import MessageList from './MessageList.jsx';
import MessageInput from './MessageInput.jsx';

export default function ChatWindow() {
  const conversation = useConversationStore(activeConversation);

  if (!conversation) {
    return (
      <div className="flex h-full flex-col">
        <MessageList conversation={null} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <ChatHeader conversation={conversation} />
      <MessageList conversation={conversation} />
      <MessageInput conversation={conversation} />
    </div>
  );
}
