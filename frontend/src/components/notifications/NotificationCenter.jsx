import { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, CheckCheck, MessageSquare, Phone, Users, X } from 'lucide-react';
import { useNotificationStore } from '../../store/notificationStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { useNavigate } from 'react-router-dom';

function iconFor(n) {
  const t = (n.type || n.kind || '').toLowerCase();
  if (t.includes('call')) return <Phone className="h-4 w-4 text-emerald-400" />;
  if (t.includes('friend') || t.includes('request')) return <Users className="h-4 w-4 text-blue-400" />;
  if (t.includes('meeting')) return <Calendar className="h-4 w-4 text-purple-400" />;
  if (t.includes('message')) return <MessageSquare className="h-4 w-4 text-primary" />;
  return <Bell className="h-4 w-4 text-muted-foreground" />;
}

function timeAgo(ts) {
  const d = new Date(ts);
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/**
 * Notification bell + dropdown panel. Mounted inside the AppLayout rail.
 */
export default function NotificationCenter() {
  const notifications = useNotificationStore((s) => s.notifications);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const load = useNotificationStore((s) => s.load);
  const markRead = useNotificationStore((s) => s.markRead);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const toast = useUiStore((s) => s.toast);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const onSelect = (n) => {
    if (!n.isRead) markRead(n.id);
    setOpen(false);
    // Deep-link where possible.
    if (n.conversationId) navigate('/');
    else if ((n.type || '').includes('friend')) navigate('/?tab=requests');
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Notifications"
        className="relative flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-12 left-1/2 z-50 w-80 -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-popover shadow-2xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h3 className="text-xs font-bold tracking-wider text-foreground uppercase">Notifications</h3>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  onClick={() => markAllRead()}
                  className="flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="Mark all as read"
                >
                  <CheckCheck size={12} />
                  Read all
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                You're all caught up.
              </p>
            ) : (
              notifications.slice(0, 30).map((n) => (
                <button
                  key={n.id}
                  onClick={() => onSelect(n)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 ${
                    n.isRead ? 'opacity-60' : ''
                  }`}
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/60">
                    {iconFor(n)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">
                      {n.title || n.type || 'Notification'}
                    </p>
                    {n.body && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{n.body}</p>
                    )}
                    <p className="mt-1 font-mono text-[9px] text-muted-foreground">
                      {timeAgo(n.createdAt || n.timestamp)}
                    </p>
                  </div>
                  {!n.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
