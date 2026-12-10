import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MessageSquare, UserPlus, ShieldBan, Flag } from 'lucide-react';
import { userService } from '../services/user.service.js';
import { friendService } from '../services/friend.service.js';
import { conversationService } from '../services/conversation.service.js';
import { reportService } from '../services/report.service.js';
import { useFriendStore } from '../store/friendStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useUiStore } from '../store/uiStore.js';
import Avatar from '../components/ui/Avatar.jsx';
import Spinner from '../components/ui/Spinner.jsx';

/**
 * Public profile page — /u/:username. Resolves via the safe public-profile
 * endpoint; actions (message, friend request, block, report) reuse the same
 * services as the in-app profile card.
 */
export default function PublicProfilePage() {
  const { username } = useParams();
  const navigate = useNavigate();
  const toast = useUiStore((s) => s.toast);
  const [user, setUser] = useState(null);
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await userService.byUsername(username);
        setUser(res?.data || res);
        setState('ready');
      } catch {
        setState('error');
      }
    })();
  }, [username]);

  const run = async (key, fn, okMsg, close = false) => {
    setBusy(key);
    try {
      await fn();
      toast(okMsg, 'success');
      await useFriendStore.getState().load();
      if (close) navigate('/');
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
      navigate('/');
    } catch (e) {
      toast(e.message || 'Could not open conversation', 'error');
    }
  };

  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 text-center shadow-2xl">
        <button
          onClick={() => navigate(-1)}
          className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft size={13} /> Back
        </button>

        {state === 'loading' && (
          <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>
        )}

        {state === 'error' && (
          <>
            <h2 className="font-heading text-lg font-bold text-foreground">User not found</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              No profile exists for @{username}.
            </p>
          </>
        )}

        {state === 'ready' && user && (
          <>
            <Avatar name={user.displayName} src={user.avatarUrl} size={80} className="mx-auto" />
            <h2 className="mt-4 font-heading text-xl font-bold text-foreground">
              {user.displayName || user.username}
            </h2>
            <p className="text-sm text-muted-foreground">@{user.username}</p>
            {user.statusMessage && (
              <p className="mt-3 text-sm text-muted-foreground italic">"{user.statusMessage}"</p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-2">
              <button
                onClick={openDm}
                className="flex items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <MessageSquare size={13} /> Message
              </button>
              <button
                onClick={() => run('add', () => friendService.sendRequest(user.id), 'Friend request sent', true)}
                disabled={busy === 'add'}
                className="flex items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                {busy === 'add' ? <Spinner className="h-3.5 w-3.5" /> : <UserPlus size={13} />} Add friend
              </button>
              <button
                onClick={() => run('block', () => friendService.block(user.id), 'User blocked', true)}
                disabled={busy === 'block'}
                className="flex items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                <ShieldBan size={13} /> Block
              </button>
              <button
                onClick={() =>
                  run('report', () =>
                    reportService.reportUser({ reportedUserId: user.id, reasonCategory: 'Reported from profile', description: '' }),
                    'Report submitted'
                  )
                }
                disabled={busy === 'report'}
                className="flex items-center justify-center gap-2 rounded-lg border border-border bg-accent px-3 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-60"
              >
                <Flag size={13} /> Report
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
