import { useEffect, useState } from 'react';
import { Phone, Video, CalendarClock, VideoIcon, Link2, Share2, CircleCheck, Mail } from 'lucide-react';
import { useCallStore } from '../store/callStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { callService } from '../services/call.service.js';
import { mediaService } from '../services/media.service.js';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import CallPanel from '../components/calls/CallPanel.jsx';

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(Number(ts));
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDuration(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

const inputCls =
  'h-11 rounded-lg border border-border bg-input px-3 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:ring-1 focus:ring-ring focus:outline-none';

export default function CallsPage() {
  const activeCall = useCallStore((s) => s.activeCall);
  const toast = useUiStore((s) => s.toast);
  const conversations = useConversationStore((s) => s.conversations);
  const loadConversations = useConversationStore((s) => s.load);
  const me = useAuthStore((s) => s.user);

  const [tab, setTab] = useState('calls'); // 'calls' | 'meetings'
  const [history, setHistory] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [startBusy, setStartBusy] = useState(false);
  const [selectedConv, setSelectedConv] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingTime, setMeetingTime] = useState('');
  const [inviteFor, setInviteFor] = useState(null); // meeting id with open email form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [instantBusy, setInstantBusy] = useState(false);
  const [instantMeeting, setInstantMeeting] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [h, m] = await Promise.all([callService.history(), callService.listMeetings()]);
      setHistory(Array.isArray(h) ? h : []);
      setMeetings(Array.isArray(m) ? m : []);
    } catch {
      setHistory([]);
      setMeetings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConversations();
    loadAll();
  }, [loadConversations]);

  if (activeCall) return <CallPanel />;

  const convName = (conv) => conv?.name || (conv?.members || []).find((m) => m.id !== me?.id)?.displayName || 'Unknown';

  const startCall = async (callType) => {
    if (!selectedConv) {
      toast('Pick a conversation first', 'error');
      return;
    }
    setStartBusy(true);
    try {
      const call = await callService.invite(selectedConv, callType);
      await mediaService.joinCall(call.id, { withVideo: callType === 'video' });
      const conv = conversations.find((c) => c.id === selectedConv);
      useCallStore.getState().startCall({
        callId: call.id,
        type: callType === 'video' ? 'video' : 'audio',
        direction: 'outgoing',
        peerId: conv?.id,
        peerName: convName(conv)
      });
    } catch (e) {
      toast(e.message || 'Could not start the call', 'error');
    } finally {
      setStartBusy(false);
    }
  };

  const createInstantLink = async () => {
    setInstantBusy(true);
    try {
      const created = await callService.createMeeting(
        `Instant Call (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        new Date().toISOString(),
        selectedConv || null
      );
      setInstantMeeting(created);
      const link = created?.joinUrl ? `${window.location.origin}${created.joinUrl}` : null;
      if (link && navigator.clipboard) {
        await navigator.clipboard.writeText(link).catch(() => {});
        toast('Call link created & copied!', 'success');
      } else {
        toast('Call link created!', 'success');
      }
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not create call link', 'error');
    } finally {
      setInstantBusy(false);
    }
  };

  const createMeeting = async () => {
    if (!meetingTitle.trim()) {
      toast('Give the meeting a title', 'error');
      return;
    }
    const startTime = meetingTime ? new Date(meetingTime).toISOString() : new Date().toISOString();
    try {
      await callService.createMeeting(meetingTitle.trim(), startTime, selectedConv || null);
      toast('Meeting created — share the link to invite people', 'success');
      setMeetingTitle('');
      setMeetingTime('');
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not create the meeting', 'error');
    }
  };

  const meetingLink = (m) => {
    if (!m?.joinUrl) return null;
    return `${window.location.origin}${m.joinUrl}`;
  };

  const copyMeetingLink = async (m) => {
    const link = meetingLink(m);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast('Meeting link copied', 'success');
    } catch {
      toast('Could not copy link', 'error');
    }
  };

  const shareMeeting = async (m) => {
    const link = meetingLink(m);
    if (!link) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: m.title, text: `Join my meeting: ${m.title}`, url: link });
        return;
      } catch {
        /* user cancelled or unsupported — fall through to copy */
      }
    }
    copyMeetingLink(m);
  };

  const setMeetingState = async (m, status) => {
    try {
      await callService.updateMeetingStatus(m.id, status);
      toast(`Meeting ${status.toLowerCase()}`, 'success');
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not update meeting', 'error');
    }
  };

  const sendEmailInvite = async (m) => {
    const email = inviteEmail.trim();
    if (!email || !email.includes('@')) {
      toast('Enter a valid email address', 'error');
      return;
    }
    setInviteBusy(true);
    try {
      await callService.inviteMeetingEmail(m.id, email);
      toast(`Invitation sent to ${email}`, 'success');
      setInviteFor(null);
      setInviteEmail('');
    } catch (e) {
      toast(e.message || 'Could not send the invitation', 'error');
    } finally {
      setInviteBusy(false);
    }
  };

  const joinMeeting = async (meeting) => {
    try {
      const room = 'meeting-' + meeting.id;
      const joinToken = meeting.joinUrl?.split('/').pop();
      await mediaService.joinMeetingRoom(room, { title: meeting.title, joinToken });
      useCallStore.getState().startCall({
        callId: meeting.id,
        type: 'meeting',
        direction: 'outgoing',
        peerId: meeting.id,
        peerName: meeting.title
      });
    } catch (e) {
      toast(e.message || 'Could not join the meeting', 'error');
    }
  };

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-6">
        <div>
          <h1 className="font-heading text-lg font-bold tracking-tight text-foreground">Calls & Meetings</h1>
          <p className="text-xs text-muted-foreground">Encrypted voice, video and scheduled rooms.</p>
        </div>
        <div className="flex rounded-lg border border-border bg-secondary p-1">
          {[
            { id: 'calls', label: 'Calls' },
            { id: 'meetings', label: 'Meetings' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
        {tab === 'calls' ? (
          <>
            <section className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">Start a call</h2>
                <Button
                  variant="secondary"
                  disabled={instantBusy}
                  onClick={createInstantLink}
                >
                  <Link2 size={14} /> {instantBusy ? 'Creating…' : 'Create call link'}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={selectedConv}
                  onChange={(e) => setSelectedConv(e.target.value)}
                  className={`${inputCls} min-w-52 flex-1 bg-input`}
                >
                  <option value="">
                    {conversations.length === 0 ? 'No conversations yet…' : 'Choose a conversation…'}
                  </option>
                  {conversations.map((c) => (
                    <option key={c.id} value={c.id}>{convName(c)}</option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  disabled={startBusy || !selectedConv}
                  onClick={() => startCall('audio')}
                >
                  <Phone size={14} /> Voice call
                </Button>
                <Button
                  disabled={startBusy || !selectedConv}
                  onClick={() => startCall('video')}
                >
                  <Video size={14} /> Video call
                </Button>
              </div>

              {conversations.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No conversations yet — add a friend in Workspace, or click <strong className="text-foreground">Create call link</strong> above to invite anyone.
                </p>
              )}

              {instantMeeting && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-500/30 bg-brand-500/10 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground">{instantMeeting.title}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {meetingLink(instantMeeting)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={() => copyMeetingLink(instantMeeting)}>
                      <Link2 size={13} /> Copy
                    </Button>
                    <Button variant="secondary" onClick={() => shareMeeting(instantMeeting)}>
                      <Share2 size={13} /> Share
                    </Button>
                    <Button onClick={() => joinMeeting(instantMeeting)}>
                      <Video size={13} /> Join now
                    </Button>
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">History</h2>
              {loading ? (
                <div className="flex justify-center py-10"><Spinner /></div>
              ) : history.length === 0 ? (
                <p className="rounded-lg border border-border bg-card py-8 text-center text-xs text-muted-foreground">
                  No calls yet. Start one above.
                </p>
              ) : (
                <div className="space-y-2">
                  {history.map((c) => {
                    const conv = conversations.find((x) => x.id === c.conversationId);
                    return (
                      <div key={c.id} className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-accent text-foreground">
                          {c.callType === 'video' ? <VideoIcon size={18} /> : <Phone size={18} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-foreground">{convName(conv)}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {c.callType === 'video' ? 'Video call' : 'Voice call'} · {fmtTime(c.startedAt)}
                            {c.durationSeconds ? ` · ${fmtDuration(c.durationSeconds)}` : ''}
                          </p>
                        </div>
                        {c.endedAt ? (
                          <span className="shrink-0 rounded-full border border-border bg-accent px-2.5 py-1 text-[10px] text-muted-foreground">Ended</span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-400">Active</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            <section className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-6">
              <h2 className="text-sm font-bold text-foreground">Schedule a meeting</h2>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="Meeting title"
                  className={`${inputCls} min-w-52 flex-1`}
                />
                <input
                  type="datetime-local"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  className={`${inputCls} [color-scheme:light_dark]`}
                />
                <Button onClick={createMeeting}>Create</Button>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Your meetings</h2>
              {loading ? (
                <div className="flex justify-center py-10"><Spinner /></div>
              ) : meetings.length === 0 ? (
                <p className="rounded-lg border border-border bg-card py-8 text-center text-xs text-muted-foreground">
                  No meetings yet. Create one above.
                </p>
              ) : (
                <div className="space-y-2">
                  {meetings.map((m) => (
                    <div key={m.id} className="rounded-lg border border-border bg-card px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-accent text-foreground">
                          <CalendarClock size={18} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-foreground">{m.title}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">{fmtTime(m.startTime)} · {m.status}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            onClick={() => copyMeetingLink(m)}
                            className="rounded-md border border-border bg-accent p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                            title="Copy invite link"
                          >
                            <Link2 size={13} />
                          </button>
                          <button
                            onClick={() => shareMeeting(m)}
                            className="rounded-md border border-border bg-accent p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                            title="Share invite"
                          >
                            <Share2 size={13} />
                          </button>
                          <button
                            onClick={() => { setInviteFor(inviteFor === m.id ? null : m.id); setInviteEmail(''); }}
                            className="rounded-md border border-border bg-accent p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                            title="Invite by email"
                          >
                            <Mail size={13} />
                          </button>
                          <button
                            onClick={() => joinMeeting(m)}
                            disabled={m.status === 'ENDED' || m.status === 'CANCELLED'}
                            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                          >
                            {m.status === 'SCHEDULED' ? 'Start now' : 'Join'}
                          </button>
                        </div>
                      </div>
                      {inviteFor === m.id && (
                        <form
                          onSubmit={(e) => { e.preventDefault(); sendEmailInvite(m); }}
                          className="mt-2 flex items-center gap-2 border-t border-border/60 pt-2"
                        >
                          <input
                            type="email"
                            required
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="guest@example.com"
                            className="h-8 min-w-0 flex-1 rounded-md border border-input bg-input px-2.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                          />
                          <button
                            type="submit"
                            disabled={inviteBusy}
                            className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {inviteBusy ? 'Sending…' : 'Send invite'}
                          </button>
                        </form>
                      )}
                      {/* Creator controls */}
                      {m.creatorId === me?.id && (m.status === 'SCHEDULED' || m.status === 'ACTIVE') && (
                        <div className="mt-2 flex items-center gap-2 border-t border-border/60 pt-2">
                          {m.status === 'SCHEDULED' && (
                            <button
                              onClick={() => setMeetingState(m, 'ACTIVE')}
                              className="flex items-center gap-1 text-[10px] font-semibold text-emerald-500 transition-colors hover:underline"
                            >
                              <CircleCheck size={11} /> Mark active
                            </button>
                          )}
                          <button
                            onClick={() => setMeetingState(m, 'ENDED')}
                            className="text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                          >
                            End meeting
                          </button>
                          <button
                            onClick={() => setMeetingState(m, 'CANCELLED')}
                            className="text-[10px] font-semibold text-muted-foreground transition-colors hover:text-destructive"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
