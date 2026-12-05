import Avatar from '../ui/Avatar.jsx';

const timeFmt = (ts) =>
  new Date(Number(ts)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function MessageBubble({ message, isOwn, showAvatar, senderName, avatarUrl }) {
  if (message.type === 'system') {
    return (
      <div className="my-3 flex justify-center">
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-zinc-400">
          {message.content}
        </span>
      </div>
    );
  }

  const failed = message.decryptionFailed;

  return (
    <div className={`flex gap-2.5 px-4 py-0.5 ${isOwn ? 'flex-row-reverse' : ''}`}>
      {showAvatar && !isOwn ? (
        <Avatar name={senderName} src={avatarUrl} size={30} className="mt-1" />
      ) : (
        <div className="w-[30px] shrink-0" />
      )}
      <div className={`flex max-w-[75%] flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {showAvatar && !isOwn && (
          <span className="mb-0.5 px-1 text-[11px] font-medium text-zinc-500">{senderName}</span>
        )}
        <div
          className={`animate-fade-in rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words ${
            failed
              ? 'border border-red-500/30 bg-red-950/40 text-red-300'
              : isOwn
                ? 'rounded-br-md bg-brand-600 text-white shadow-sm shadow-brand-950/40'
                : 'rounded-bl-md bg-white/10 text-zinc-100'
          }`}
        >
          {message.content}
        </div>
        <div className="mt-0.5 flex items-center gap-1 px-1 text-[10px] text-zinc-500">
          <span>{timeFmt(message.timestamp || message.createdAt)}</span>
          {isOwn && (
            <span title={message.status || 'sent'}>
              {message.status === 'read' ? (
                <span className="text-brand-400">✓✓</span>
              ) : message.status === 'delivered' ? (
                <span className="text-zinc-400">✓✓</span>
              ) : (
                <span className="text-zinc-500">✓</span>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
