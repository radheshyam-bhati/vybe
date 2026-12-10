import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, MessageSquare, Phone, Video, UserPlus, UserCheck, ShieldBan, Flag, Check, Loader2
} from 'lucide-react';
import { useFriendStore } from '../../store/friendStore.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { friendService } from '../../services/friend.service.js';
import { reportService } from '../../services/report.service.js';
import { conversationService } from '../../services/conversation.service.js';
import Avatar from '../ui/Avatar.jsx';

const REASONS = [
  'Harassment or bullying',
  'Spam or scam',
  'Inappropriate content',
  'Impersonation',
  'Other'
];

function ReportForm({ user, onClose }) {
  const toast = useUiStore((s) => s.toast);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await reportService.reportUser({
        reportedUserId: user.id,
        reasonCategory: reason,
        description: details
      });
      toast('Report submitted. Our team will review it.', 'success');
      onClose();
    } catch (e) {
      toast(e.message || 'Could not submit report', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-border p-4">
      <p className="text-xs font-semibold text-foreground">Why are you reporting {user.displayName || user.username}?</p>
      <div className="space-y-1.5">
        {REASONS.map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input
              type="radio"
              name="report-reason"
              checked={reason === r}
              onChange={() => setReason(r)}
              className="accent-primary"
            />
            {r}
          </label>
        ))}
      </div>
      <textarea
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        rows={2}
        placeholder="Additional details (optional)"
        className="w-full resize-none rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
      />
      <button
        onClick={submit}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-destructive px-3 py-2 text-xs font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {busy && <Loader2 size={12} className="animate-spin" />}
        Submit report
      </button>
    </div>
  );
}

/**
 * Profile card modal for any user — works from search results, contacts,
 * conversation members and friend requests.
 */
export default function UserCardModal({ user, onClose }) {
  const me = useAuthStore((s) => s.user);
  const friends = useFriendStore((s) => s.friends);
  const incoming = useFriendStore((s) => s.incoming);
  const outgoing = useFriendStore((s) => s.outgoing);
  const blocked = useFriendStore((s) => s.blocked);
  const toast = useUiStore((s) => s.toast);
  const navigate = useNavigate();

  const [busy, setBusy] = useState(null);
  const [showReport, setShowReport] = useState(false);

  const rel = useMemo(() => {
    const id = user?.id;
    if (!id) return 'none';
    if ((friends || []).some((f) => f.id === id)) return 'friend';
    if ((incoming || []).some((r) => (r.sender?.id || r.fromUserId) === id)) return 'incoming';
    if ((outgoing || []).some((r) => (r.receiver?.id || r.toUserId) === id)) return 'outgoing';
    if ((blocked || []).some((b) => (b.blocked?.id || b.id) === id)) return 'blocked';
    return 'none';
  }, [user, friends, incoming, outgoing, blocked]);

  if (!user) return null;

  const name = user.displayName || user.username || user.name || 'User';
  const isSelf = me?.id === user.id;

  const run = async (key, fn, okMsg) => {
    setBusy(key);
    try {
      await fn();
      if (okMsg) toast(okMsg, 'success');
      await useFriendStore.getState().load();
    } catch (e) {
      toast(e.message || 'Action failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const openDm = async () => {
    try {
      const conv = await conversationService.create(user.id);
      useConversationStore.getState().upsert(conv);
      useConversationStore.getState().setActive(conv.id);
      onClose();
      navigate('/');
    } catch (e) {
      toast(e.message || 'Could not open conversation', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl border border-border bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-secondary px-5 pt-8 pb-4 text-center">
          <button
            onClick={onClose}
            className="absolute top-3 right-3 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X size={16} />
          </button>
          <Avatar name={name} src={user.avatarUrl} size={72} online={user.online} className="mx-auto" />
          <h3 className="mt-3 font-heading text-base font-bold text-foreground">{name}</h3>
          {user.username && <p className="text-xs text-muted-foreground">@{user.username}</p>}
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px]">
            <span className={`h-1.5 w-1.5 rounded-full ${user.online ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
            <span className={user.online ? 'text-emerald-500' : 'text-muted-foreground'}>
              {user.online ? 'Active now' : 'Offline'}
            </span>
          </p>
          {user.statusMessage && (
            <p className="mt-2 text-xs text-muted-foreground italic">"{user.statusMessage}"</p>
          )}
        </div>

        {!isSelf && !showReport && (
          <div className="space-y-2 p-4">
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={openDm}
                className="flex flex-col items-center gap-1 rounded-lg border border-border bg-accent px-2 py-2.5 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800"
              >
                <MessageSquare size={15} /> Message
              </button>
              <button
                onClick={() => toast('Voice calls start from a conversation', 'info')}
                className="flex flex-col items-center gap-1 rounded-lg border border-border bg-accent px-2 py-2.5 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800"
              >
                <Phone size={15} /> Call
              </button>
              <button
                onClick={() => toast('Video calls start from a conversation', 'info')}
                className="flex flex-col items-center gap-1 rounded-lg border border-border bg-accent px-2 py-2.5 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800"
              >
                <Video size={15} /> Video
              </button>
            </div>

            {rel === 'friend' ? (
              <button
                onClick={() => run('remove', () => friendService.removeFriend(user.id), 'Friend removed')}
                disabled={busy === 'remove'}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                {busy === 'remove' ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />}
                Friends — remove
              </button>
            ) : rel === 'incoming' ? (
              <p className="rounded-lg bg-accent px-3 py-2 text-center text-[11px] text-muted-foreground">
                Respond to this request from the Requests tab.
              </p>
            ) : rel === 'outgoing' ? (
              <button
                onClick={() => {
                  const req = (outgoing || []).find((r) => (r.receiver?.id || r.toUserId) === user.id);
                  if (req) run('cancel', () => friendService.cancelRequest(req.id), 'Request cancelled');
                }}
                disabled={busy === 'cancel'}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                {busy === 'cancel' ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                Request sent — cancel
              </button>
            ) : rel === 'blocked' ? (
              <button
                onClick={() => run('unblock', () => friendService.unblock(user.id), 'User unblocked')}
                disabled={busy === 'unblock'}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                {busy === 'unblock' ? <Loader2 size={13} className="animate-spin" /> : <ShieldBan size={13} />}
                Unblock user
              </button>
            ) : (
              <button
                onClick={() => run('add', () => friendService.sendRequest(user.id), 'Friend request sent')}
                disabled={busy === 'add'}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {busy === 'add' ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                Add friend
              </button>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              {rel !== 'blocked' && (
                <button
                  onClick={() => {
                    const req = (friends || []).find((f) => f.id === user.id);
                    run('block', () => friendService.block(user.id), 'User blocked');
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <ShieldBan size={12} /> Block
                </button>
              )}
              <button
                onClick={() => setShowReport(true)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Flag size={12} /> Report
              </button>
            </div>
          </div>
        )}

        {showReport && <ReportForm user={user} onClose={onClose} />}
      </div>
    </div>
  );
}
