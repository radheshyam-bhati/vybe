import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Video, CalendarClock, CircleAlert, ArrowLeft } from 'lucide-react';
import { callService } from '../services/call.service.js';
import { mediaService } from '../services/media.service.js';
import { useCallStore } from '../store/callStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import Spinner from '../components/ui/Spinner.jsx';

/**
 * Meeting invite landing — /meeting/:token. Resolves the public join link
 * via GET /api/meetings/join/{token}, then joins the LiveKit room through
 * the standard room-token flow (which enforces membership server-side).
 */
export default function MeetingJoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const toast = useUiStore((s) => s.toast);
  const [meeting, setMeeting] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | error | joining
  const [error, setError] = useState('');
  const authStatus = useAuthStore((s) => s.status);

  useEffect(() => {
    (async () => {
      try {
        const res = await callService.resolveMeetingLink(token);
        setMeeting(res?.data || res);
        setState('ready');
      } catch (e) {
        setState('error');
        setError(e.message || 'This meeting link is invalid or has expired.');
      }
    })();
  }, [token]);

  const join = async () => {
    if (!meeting) return;
    setState('joining');
    try {
      const room = 'meeting-' + meeting.id;
      await mediaService.joinMeetingRoom(room, { title: meeting.title, joinToken: token });
      useCallStore.getState().startCall({
        callId: meeting.id,
        type: 'meeting',
        direction: 'outgoing',
        peerId: meeting.id,
        peerName: meeting.title,
        creatorId: meeting.creatorId,
        joinUrl: meeting.joinUrl || `/meeting/${token}`
      });
      navigate('/');
    } catch (e) {
      setState('ready');
      toast(e.message || 'Could not join the meeting', 'error');
    }
  };

  const fmtWhen = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleString([], {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 shadow-2xl">
        {state === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner className="h-6 w-6" />
            <p className="text-sm text-muted-foreground">Loading meeting…</p>
          </div>
        )}

        {state === 'error' && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CircleAlert size={32} className="text-destructive" />
            <h2 className="font-heading text-lg font-bold text-foreground">Meeting unavailable</h2>
            <p className="text-sm text-muted-foreground">{error}</p>
            <button
              onClick={() => navigate('/')}
              className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <ArrowLeft size={14} /> Back to Vybe
            </button>
          </div>
        )}

        {(state === 'ready' || state === 'joining') && meeting && (
          <div className="space-y-5">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Video size={22} />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading text-lg font-bold text-foreground">{meeting.title}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarClock size={12} />
                  {fmtWhen(meeting.startTime) || 'Starts now'}
                </p>
                <span className="mt-2 inline-block rounded border border-border bg-accent px-2 py-0.5 font-mono text-[10px] text-muted-foreground uppercase">
                  {meeting.status || 'Scheduled'}
                </span>
              </div>
            </div>

            {authStatus === 'authed' ? (
              <button
                onClick={join}
                disabled={state === 'joining'}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {state === 'joining' ? <Spinner className="h-4 w-4" /> : <Video size={15} />}
                {state === 'joining' ? 'Joining…' : 'Join meeting'}
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-center text-xs text-muted-foreground">
                  Sign in or create a free account to join this meeting.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => navigate(`/login?returnTo=${encodeURIComponent(`/meeting/${token}`)}`)}
                    className="rounded-lg border border-border bg-accent px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-zinc-800"
                  >
                    Sign in
                  </button>
                  <button
                    onClick={() => navigate(`/signup?returnTo=${encodeURIComponent(`/meeting/${token}`)}`)}
                    className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    Create account
                  </button>
                </div>
              </div>
            )}
            <button
              onClick={() => navigate('/')}
              className="w-full rounded-lg border border-border bg-accent px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-zinc-800"
            >
              Maybe later
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
