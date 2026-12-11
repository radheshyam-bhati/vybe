import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageSquare, UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';
import { invitationService } from '../services/invitation.service.js';
import { useAuthStore } from '../store/authStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useFriendStore } from '../store/friendStore.js';
import { useUiStore } from '../store/uiStore.js';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function ChatInvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const authStatus = useAuthStore((s) => s.status);
  const toast = useUiStore((s) => s.toast);

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    invitationService
      .validate(token)
      .then((data) => {
        if (!alive) return;
        setInfo(data);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e?.message || 'This chat invite link is invalid or has expired.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const handleOpenChat = async () => {
    if (!token || joining) return;
    setJoining(true);
    try {
      const res = await invitationService.redeemLink(token);
      await Promise.all([
        useConversationStore.getState().load(),
        useFriendStore.getState().load(),
      ]);
      if (res?.conversationId) {
        useConversationStore.getState().setActive(res.conversationId);
      }
      toast(`Connected with ${res?.inviterName || info?.inviterName || 'your contact'}`, 'success');
      navigate('/', { replace: true });
    } catch (e) {
      toast(e?.message || 'Could not accept chat invite', 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner size={24} />
            <p className="text-sm text-muted-foreground">Validating chat invite link…</p>
          </div>
        ) : error ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
              <AlertCircle size={24} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-foreground">Invite Unavailable</h1>
              <p className="mt-1 text-xs text-muted-foreground">{error}</p>
            </div>
            <Link
              to="/"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground"
            >
              Go to Vybe
            </Link>
          </div>
        ) : (
          <div className="space-y-5 text-center">
            <div className="flex flex-col items-center gap-3">
              <Avatar
                name={info?.inviterName || 'Vybe User'}
                src={info?.inviterAvatarUrl || undefined}
                size={64}
              />
              <div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
                  <CheckCircle2 size={12} /> Chat Invite
                </span>
                <h1 className="mt-2 text-xl font-bold text-foreground">
                  {info?.inviterName || 'Someone'} invited you to chat
                </h1>
                {info?.inviterUsername && (
                  <p className="text-xs text-muted-foreground">@{info.inviterUsername}</p>
                )}
              </div>
            </div>

            {info?.message && (
              <div className="rounded-xl border border-border bg-secondary/50 p-3 text-xs text-foreground/90">
                &ldquo;{info.message}&rdquo;
              </div>
            )}

            {authStatus === 'authed' ? (
              <div className="space-y-2.5">
                <Button
                  onClick={handleOpenChat}
                  disabled={joining}
                  className="h-11 w-full"
                >
                  <MessageSquare size={16} />
                  {joining ? 'Connecting…' : `Connect & Chat with ${info?.inviterName || 'them'}`}
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Adds {info?.inviterName || 'them'} to your contacts & opens a direct chat for messaging and calls.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <Link
                  to={`/signup?invite=${encodeURIComponent(token)}`}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <UserPlus size={16} />
                  Create Account & Chat
                </Link>
                <Link
                  to={`/login?returnTo=${encodeURIComponent(`/chat-invite/${token}`)}`}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary text-xs font-semibold text-foreground transition-colors hover:bg-accent"
                >
                  Sign In to Connect
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
