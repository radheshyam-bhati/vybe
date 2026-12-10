import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Reply, Smile, Copy, Pencil, Trash2, Flag, ExternalLink, MessagesSquare } from 'lucide-react';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '✅'];

/**
 * Context menu for a message — reply, react, copy, edit/delete (own),
 * report (others'). Rendered at fixed coordinates; closes on outside click
 * or Escape.
 */
export default function MessageContextMenu({ x, y, message, isOwn, onClose, onAction }) {
  const ref = useRef(null);
  const [sub, setSub] = useState(null); // 'react' | null

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - 8) left = window.innerWidth - rect.width - 8;
    if (top + rect.height > window.innerHeight - 8) top = window.innerHeight - rect.height - 8;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${Math.max(8, top)}px`;
  }, [x, y, sub]);

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const item = (icon, label, fn, danger = false) => (
    <button
      key={label}
      onClick={() => {
        onClose();
        fn();
      }}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-accent ${
        danger ? 'text-destructive' : 'text-foreground'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div
      ref={ref}
      className="fixed z-[80] w-48 overflow-hidden rounded-xl border border-border bg-popover py-1 shadow-2xl"
    >
      {sub === 'react' ? (
        <div className="flex items-center justify-between gap-1 px-2 py-1.5">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => {
                onAction('react', e);
                onClose();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-base transition-transform hover:scale-110 hover:bg-accent"
            >
              {e}
            </button>
          ))}
        </div>
      ) : (
        <>
          {item(<Reply size={13} />, 'Reply', () => onAction('reply'))}
          {item(<MessagesSquare size={13} />, 'Open thread', () => onAction('thread'))}
          {item(<Smile size={13} />, 'React', () => setSub('react'))}
          {!message?.fileId &&
            item(<Copy size={13} />, 'Copy text', async () => {
              try {
                await navigator.clipboard.writeText(message?.content || '');
              } catch {
                /* clipboard unavailable */
              }
            })}
          {message?.link && item(<ExternalLink size={13} />, 'Open link', () => window.open(message.link, '_blank', 'noopener'))}
          {isOwn && item(<Pencil size={13} />, 'Edit', () => onAction('edit'))}
          {isOwn && item(<Trash2 size={13} />, 'Delete', () => onAction('delete'), true)}
          {!isOwn && item(<Flag size={13} />, 'Report', () => onAction('report'), true)}
        </>
      )}
    </div>
  );
}
