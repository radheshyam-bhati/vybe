import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  CalendarClock,
  CircleAlert,
  ArrowLeft,
  User,
  Mail,
} from 'lucide-react';
import { callService } from '../services/call.service.js';
import { mediaService } from '../services/media.service.js';
import { useCallStore } from '../store/callStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import Spinner from '../components/ui/Spinner.jsx';

/**
 * Pre-join & Meeting invite landing — /meeting/:token.
 * Allows both authenticated users and unauthenticated guests (Display Name + optional email)
 * to join directly with microphone and camera OFF by default.
 */
export default function MeetingJoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const toast = useUiStore((s) => s.toast);
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);

  const [meeting, setMeeting] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | error | joining
  const [error, setError] = useState('');
  const [displayName, setDisplayName] = useState(() => user?.displayName || '');
  const [guestEmail, setGuestEmail] = useState('');
  // Always start with microphone and camera OFF by default
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);

  useEffect(() => {
    if (user?.displayName && !displayName) {
      setDisplayName(user.displayName);
    }
  }, [user?.displayName]);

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

  const join = async (e) => {
    e?.preventDefault();
    if (!meeting) return;

    const isAuthed = authStatus === 'authed';
    const trimmedName = displayName.trim();
    if (!isAuthed && trimmedName.length < 2) {
      toast('Please enter your display name (at least 2 characters)', 'error');
      return;
    }

    setState('joining');
    try {
      const room = 'meeting-' + meeting.id;
      if (isAuthed) {
        await mediaService.joinMeetingRoom(room, {
          title: meeting.title,
          joinToken: token,
          publishAudio: micOn,
          publishVideo: camOn,
        });
        useCallStore.getState().startCall({
          callId: meeting.id,
          type: 'meeting',
          direction: 'outgoing',
          peerId: meeting.id,
          peerName: meeting.title,
          creatorId: meeting.creatorId,
          joinUrl: meeting.joinUrl || `/meeting/${token}`,
          isGuest: false,
        });
        navigate('/');
      } else {
        const guestData = await mediaService.joinMeetingAsGuest(
          token,
          trimmedName,
          guestEmail.trim(),
          { publishAudio: micOn, publishVideo: camOn }
        );
        useCallStore.getState().startCall({
          callId: meeting.id,
          type: 'meeting',
          direction: 'outgoing',
          peerId: meeting.id,
          peerName: meeting.title,
          creatorId: meeting.creatorId,
          joinUrl: meeting.joinUrl || `/meeting/${token}`,
          isGuest: true,
          guestToken: guestData.guestToken,
          guestId: guestData.guestId,
          displayName: guestData.displayName || trimmedName,
        });
      }
    } catch (err) {
      setState('ready');
      toast(err.message || 'Could not join the meeting', 'error');
    }
  };

  const fmtWhen = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const isAuthed = authStatus === 'authed';

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl sm:p-8">
        {state === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner className="h-6 w-6" />
            <p className="text-sm text-muted-foreground">Validating meeting invitation…</p>
          </div>
        )}

        {state === 'error' && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CircleAlert size={34} className="text-destructive" />
            <h2 className="font-heading text-lg font-bold text-foreground">Meeting unavailable</h2>
            <p className="text-sm text-muted-foreground">{error}</p>
            <button
              onClick={() => navigate(isAuthed ? '/' : '/login')}
              className="mt-3 flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <ArrowLeft size={14} /> {isAuthed ? 'Back to Vybe' : 'Go to Sign In'}
            </button>
          </div>
        )}

        {(state === 'ready' || state === 'joining') && meeting && (
          <form onSubmit={join} className="space-y-5">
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

            {/* Pre-join Microphone & Camera Defaults (OFF by default) */}
            <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
              <p className="mb-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Pre-join Audio &amp; Video (OFF by default)
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMicOn((v) => !v)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    micOn
                      ? 'border-success/50 bg-success/15 text-success'
                      : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {micOn ? <Mic size={15} /> : <MicOff size={15} />}
                  <span>{micOn ? 'Mic ON' : 'Mic OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCamOn((v) => !v)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    camOn
                      ? 'border-success/50 bg-success/15 text-success'
                      : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {camOn ? <Video size={15} /> : <VideoOff size={15} />}
                  <span>{camOn ? 'Camera ON' : 'Camera OFF'}</span>
                </button>
              </div>
            </div>

            {/* Guest Display Name & Optional Email */}
            {!isAuthed && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Display Name <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <User size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Enter your name to join"
                      className="h-11 w-full rounded-xl border border-border bg-input pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Email Address <span className="text-[11px] font-normal">(optional)</span>
                  </label>
                  <div className="relative">
                    <Mail size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 w-full rounded-xl border border-border bg-input pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={state === 'joining'}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {state === 'joining' ? <Spinner className="h-4 w-4" /> : <Video size={16} />}
              <span>{state === 'joining' ? 'Joining…' : isAuthed ? 'Join Meeting' : 'Join as Guest'}</span>
            </button>

            {!isAuthed && (
              <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                <span>Have an account?</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/login?returnTo=${encodeURIComponent(`/meeting/${token}`)}`)}
                    className="font-semibold text-foreground hover:underline"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/signup?returnTo=${encodeURIComponent(`/meeting/${token}`)}`)}
                    className="font-semibold text-foreground hover:underline"
                  >
                    Create account
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
