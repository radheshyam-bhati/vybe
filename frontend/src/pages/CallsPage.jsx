import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Phone,
  Video,
  CalendarClock,
  Link2,
  Share2,
  CircleCheck,
  Mail,
  Search,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Plus,
  Pencil,
  Check,
  X,
  Users,
  Clock,
  ArrowRight,
  Copy,
  Sparkles,
  RefreshCw,
  MessageSquare,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useCallStore } from '../store/callStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { callService } from '../services/call.service.js';
import { mediaService } from '../services/media.service.js';
import { realtime } from '../services/realtime.js';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import CallPanel from '../components/calls/CallPanel.jsx';

function parseDate(ts) {
  if (!ts) return null;
  const d =
    typeof ts === 'number' || /^\d+$/.test(String(ts))
      ? new Date(Number(ts))
      : new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtTime(ts) {
  const d = parseDate(ts);
  if (!d) return '—';
  return (
    d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' +
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
}

function toLocalInputValue(ts) {
  const d = parseDate(ts);
  if (!d) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultScheduleSlot(offsetMinutes = 60) {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  const mins = Math.ceil(d.getMinutes() / 15) * 15;
  d.setMinutes(mins, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function fmtExpiryRemaining(expiresAt) {
  const d = parseDate(expiresAt);
  if (!d) return null;
  const mins = Math.max(0, Math.ceil((d.getTime() - Date.now()) / 60_000));
  return mins <= 1 ? '< 1m left if unused' : `${mins}m left if unused`;
}

function fmtDuration(sec) {
  if (!sec || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

const inputCls =
  'h-10 w-full rounded-xl border border-border bg-input px-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none';

function SkeletonRows({ count = 4 }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 animate-pulse"
        >
          <div className="h-10 w-10 rounded-full bg-muted shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-36 rounded bg-muted" />
            <div className="h-2.5 w-52 rounded bg-muted/70" />
          </div>
          <div className="h-7 w-16 rounded-lg bg-muted" />
        </div>
      ))}
    </div>
  );
}

export default function CallsPage() {
  const navigate = useNavigate();
  const activeCall = useCallStore((s) => s.activeCall);
  const toast = useUiStore((s) => s.toast);
  const conversations = useConversationStore((s) => s.conversations);
  const loadConversations = useConversationStore((s) => s.load);
  const me = useAuthStore((s) => s.user);

  const [tab, setTab] = useState('calls'); // 'calls' | 'meetings'
  const [history, setHistory] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);

  // Start call state
  const [selectedConv, setSelectedConv] = useState('');
  const [contactQuery, setContactQuery] = useState('');
  const [startBusy, setStartBusy] = useState(null); // 'audio' | 'video' | null

  // Instant link state
  const [instantBusy, setInstantBusy] = useState(false);
  const [instantMeeting, setInstantMeeting] = useState(null);

  // Manual join by invite link / code
  const [joinLinkInput, setJoinLinkInput] = useState('');
  const [joinLinkBusy, setJoinLinkBusy] = useState(false);

  // Call history filters
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'voice' | 'video' | 'missed'
  const [historyQuery, setHistoryQuery] = useState('');

  // Meeting creation & editing
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => defaultScheduleSlot(60).date);
  const [meetingClock, setMeetingClock] = useState(() => defaultScheduleSlot(60).time);
  const [meetingConv, setMeetingConv] = useState('');
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [meetingQuery, setMeetingQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Email invite state
  const [inviteFor, setInviteFor] = useState(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [h, m] = await Promise.all([callService.history(), callService.listMeetings()]);
      setHistory(Array.isArray(h) ? h : []);
      setMeetings(Array.isArray(m) ? m : []);
    } catch (e) {
      toast(e.message || 'Could not load calls and meetings', 'error');
      setHistory([]);
      setMeetings([]);
    } finally {
      setLoading(false);
    }
  };

  const wasInCallRef = useRef(false);

  useEffect(() => {
    loadConversations();
    loadAll();
  }, [loadConversations]);

  useEffect(() => {
    if (activeCall) {
      wasInCallRef.current = true;
    } else if (wasInCallRef.current) {
      wasInCallRef.current = false;
      loadAll();
    }
  }, [activeCall]);

  const convName = (conv) => {
    if (!conv) return 'Conversation';
    if (conv.name) return conv.name;
    const other = (conv.members || []).find((m) => m.id !== me?.id);
    return other?.displayName || other?.username || 'Direct Chat';
  };

  const convPeer = (conv) => {
    if (!conv || conv.isGroup) return null;
    return (conv.members || []).find((m) => m.id !== me?.id) || null;
  };

  const filteredConversations = useMemo(() => {
    const q = contactQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => convName(c).toLowerCase().includes(q));
  }, [conversations, contactQuery, me?.id]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return history.filter((c) => {
      if (historyFilter === 'voice' && c.callType === 'video') return false;
      if (historyFilter === 'video' && c.callType !== 'video') return false;
      if (historyFilter === 'missed' && !c.missed) return false;
      if (q) {
        const conv = conversations.find((x) => x.id === c.conversationId);
        const name = (conv ? convName(conv) : c.callerName || '').toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [history, historyFilter, historyQuery, conversations, me?.id]);

  const { instantMeetings, upcomingMeetings, pastMeetings } = useMemo(() => {
    const q = meetingQuery.trim().toLowerCase();
    const filtered = meetings.filter((m) => !q || (m.title || '').toLowerCase().includes(q));
    return {
      instantMeetings: filtered.filter((m) => m.instant && (m.status === 'ACTIVE' || m.status === 'SCHEDULED')),
      upcomingMeetings: filtered.filter((m) => !m.instant && (m.status === 'ACTIVE' || m.status === 'SCHEDULED')),
      pastMeetings: filtered.filter((m) => m.status === 'ENDED' || m.status === 'CANCELLED'),
    };
  }, [meetings, meetingQuery]);

  if (activeCall) return <CallPanel />;

  const startCall = async (callType, convIdOverride = null) => {
    const targetConvId = convIdOverride || selectedConv;
    if (!targetConvId) {
      toast('Select a contact or conversation first', 'error');
      return;
    }
    setStartBusy(callType);
    try {
      const call = await callService.invite(targetConvId, callType);
      await mediaService.joinCall(call.id, { withVideo: callType === 'video' });
      const conv = conversations.find((c) => c.id === targetConvId);
      useCallStore.getState().startCall({
        callId: call.id,
        type: callType === 'video' ? 'video' : 'audio',
        direction: 'outgoing',
        peerId: conv?.id || targetConvId,
        peerName: convName(conv),
        joined: true,
      });
      if (call?.peerOnline) {
        toast(`Ringing ${convName(conv)}…`, 'info');
      }
    } catch (e) {
      toast(e.message || 'Could not start the call', 'error');
    } finally {
      setStartBusy(null);
    }
  };

  const createInstantLink = async () => {
    setInstantBusy(true);
    try {
      const created = await callService.createMeeting(
        `Instant Call (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        new Date().toISOString(),
        selectedConv || null,
        true
      );
      setInstantMeeting(created);
      const link = created?.joinUrl ? `${window.location.origin}${created.joinUrl}` : null;
      if (link && navigator.clipboard) {
        await navigator.clipboard.writeText(link).catch(() => {});
        toast('Call link copied — expires in 15 min if no one joins', 'success');
      } else {
        toast('Call link created — expires in 15 min if no one joins', 'success');
      }
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not create call link', 'error');
    } finally {
      setInstantBusy(false);
    }
  };

  const createMeeting = async (e) => {
    e?.preventDefault();
    if (!meetingTitle.trim()) {
      toast('Give the meeting a title', 'error');
      return;
    }
    if (!meetingDate || !meetingClock) {
      toast('Select both a date and time for the meeting', 'error');
      return;
    }
    const parsed = new Date(`${meetingDate}T${meetingClock}`);
    if (Number.isNaN(parsed.getTime())) {
      toast('Invalid date or time selected', 'error');
      return;
    }
    setCreatingMeeting(true);
    try {
      await callService.createMeeting(meetingTitle.trim(), parsed.toISOString(), meetingConv || null, false);
      toast('Meeting scheduled — share the link to invite people', 'success');
      setMeetingTitle('');
      const nextSlot = defaultScheduleSlot(60);
      setMeetingDate(nextSlot.date);
      setMeetingClock(nextSlot.time);
      setMeetingConv('');
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not schedule the meeting', 'error');
    } finally {
      setCreatingMeeting(false);
    }
  };

  const saveMeetingEdit = async (m) => {
    if (!editTitle.trim()) {
      toast('Meeting title cannot be empty', 'error');
      return;
    }
    setEditBusy(true);
    try {
      const payload = {
        title: editTitle.trim(),
        startTime: editTime ? new Date(editTime).toISOString() : m.startTime,
      };
      await callService.updateMeeting(m.id, payload);
      toast('Meeting updated', 'success');
      setEditingId(null);
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not update meeting', 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const sendLinkInChat = async (m) => {
    const convId = m?.conversationId || selectedConv;
    const link = meetingLink(m);
    if (!convId || !link) return;
    try {
      await realtime.sendMessage(convId, `Join our Vybe call "${m.title}": ${link}`, {});
      useConversationStore.getState().setActive(convId);
      toast('Invite link sent in chat', 'success');
      navigate('/');
    } catch (e) {
      toast(e?.message || 'Could not send invite link in chat', 'error');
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
        peerName: meeting.title,
        creatorId: meeting.creatorId,
        joinUrl: meeting.joinUrl,
      });
    } catch (e) {
      toast(e.message || 'Could not join the meeting', 'error');
    }
  };

  const extractMeetingToken = (raw) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const match = trimmed.match(/\/(?:meeting|join)\/([A-Za-z0-9_-]+)/);
    if (match) return match[1];
    return trimmed.replace(/^\/+/, '');
  };

  const joinByInviteLink = async (e) => {
    e.preventDefault();
    const token = extractMeetingToken(joinLinkInput);
    if (!token) {
      toast('Paste a meeting link or invite code first', 'error');
      return;
    }
    setJoinLinkBusy(true);
    try {
      const meeting = await callService.resolveMeetingLink(token);
      if (!meeting?.id) {
        toast('Meeting link is invalid or has expired', 'error');
        return;
      }
      setJoinLinkInput('');
      await joinMeeting(meeting);
    } catch (err) {
      toast(err?.message || 'Meeting link is invalid or has expired', 'error');
    } finally {
      setJoinLinkBusy(false);
    }
  };

  const statusBadge = (status) => {
    if (status === 'ACTIVE') {
      return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-500 dark:text-emerald-400';
    }
    if (status === 'SCHEDULED') {
      return 'border-primary/30 bg-primary/10 text-primary';
    }
    if (status === 'CANCELLED') {
      return 'border-destructive/30 bg-destructive/10 text-destructive';
    }
    return 'border-border bg-muted text-muted-foreground';
  };

  const renderMeetingCard = (m) => {
    const isClosed = m.status === 'ENDED' || m.status === 'CANCELLED';
    const isCreator = m.creatorId === me?.id;
    const isEditing = editingId === m.id;
    const linkedConv = m.conversationId
      ? conversations.find((c) => c.id === m.conversationId)
      : null;

    return (
      <div
        key={m.id}
        className="rounded-2xl border border-border bg-card p-4 shadow-sm transition-all hover:border-ring/40"
      >
        {isEditing ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Meeting title"
                className={inputCls}
              />
              <input
                type="datetime-local"
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
                className={`${inputCls} [color-scheme:light_dark]`}
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setEditingId(null)}
                disabled={editBusy}
              >
                <X size={14} /> Cancel
              </Button>
              <Button onClick={() => saveMeetingEdit(m)} disabled={editBusy}>
                <Check size={14} /> {editBusy ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                    m.status === 'ACTIVE'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                      : 'border-border bg-accent text-foreground'
                  }`}
                >
                  <CalendarClock size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-foreground">{m.title}</h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusBadge(
                        m.status
                      )}`}
                    >
                      {m.status === 'ACTIVE' && (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      )}
                      {m.status}
                    </span>
                    {m.instant && m.expiresAt && !isClosed && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500">
                        {fmtExpiryRemaining(m.expiresAt)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} /> {fmtTime(m.startTime)}
                    </span>
                    {linkedConv && (
                      <span className="inline-flex items-center gap-1">
                        <Users size={12} /> {convName(linkedConv)}
                      </span>
                    )}
                  </div>
                  {meetingLink(m) && !isClosed && (
                    <p className="mt-1.5 truncate font-mono text-[11px] text-muted-foreground/80">
                      {meetingLink(m)}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {!isClosed && (
                  <>
                    <button
                      onClick={() => copyMeetingLink(m)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-secondary text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      title="Copy invite link"
                      aria-label="Copy invite link"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      onClick={() => shareMeeting(m)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-secondary text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      title="Share invite"
                      aria-label="Share invite"
                    >
                      <Share2 size={14} />
                    </button>
                    <button
                      onClick={() => {
                        setInviteFor(inviteFor === m.id ? null : m.id);
                        setInviteEmail('');
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-secondary text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      title="Invite by email"
                      aria-label="Invite by email"
                    >
                      <Mail size={14} />
                    </button>
                  </>
                )}
                <Button
                  onClick={() => joinMeeting(m)}
                  disabled={isClosed}
                  className="h-9 px-3.5 text-xs"
                >
                  <Video size={14} />
                  {m.status === 'SCHEDULED' ? 'Start' : isClosed ? 'Closed' : 'Join'}
                </Button>
              </div>
            </div>

            {inviteFor === m.id && !isClosed && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendEmailInvite(m);
                }}
                className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3"
              >
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="h-9 min-w-[180px] flex-1 rounded-xl border border-border bg-input px-3 text-xs text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                />
                <Button type="submit" disabled={inviteBusy} className="h-9 px-3.5 text-xs">
                  {inviteBusy ? 'Sending…' : 'Send invite'}
                </Button>
              </form>
            )}

            {isCreator && !isClosed && (
              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-border/70 pt-2.5 text-xs">
                {m.status === 'SCHEDULED' && (
                  <button
                    onClick={() => setMeetingState(m, 'ACTIVE')}
                    className="inline-flex items-center gap-1 font-medium text-emerald-500 transition-colors hover:underline"
                  >
                    <CircleCheck size={13} /> Mark active
                  </button>
                )}
                <button
                  onClick={() => {
                    setEditingId(m.id);
                    setEditTitle(m.title || '');
                    setEditTime(toLocalInputValue(m.startTime));
                  }}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Pencil size={12} /> Edit
                </button>
                <button
                  onClick={() => setMeetingState(m, 'ENDED')}
                  className="font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  End meeting
                </button>
                <button
                  onClick={() => setMeetingState(m, 'CANCELLED')}
                  className="font-medium text-muted-foreground transition-colors hover:text-destructive"
                >
                  Cancel
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Page Header */}
      <header className="shrink-0 border-b border-border bg-secondary/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="font-heading text-xl font-bold tracking-tight text-foreground">
              Calls & Meetings
            </h1>
            <p className="text-xs text-muted-foreground">
              End-to-end encrypted voice, 4K adaptive video, and scheduled rooms.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-xl border border-border bg-card p-1">
              {[
                { id: 'calls', label: 'Calls', count: history.length },
                { id: 'meetings', label: 'Meetings', count: upcomingMeetings.length },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    tab === t.id
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                        tab === t.id
                          ? 'bg-white/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <Button
              variant="secondary"
              onClick={() => setTab('meetings')}
              className="h-9 px-3.5 text-xs"
            >
              <Plus size={14} /> Schedule Meeting
            </Button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Workspace */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
          {/* Quick Actions Strip */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <button
              onClick={() => {
                setTab('calls');
                if (selectedConv) startCall('audio');
                else if (conversations[0]) {
                  setSelectedConv(conversations[0].id);
                  toast('Contact selected — click Voice Call or choose another contact', 'info');
                } else {
                  toast('Add a contact first or create a call link', 'info');
                }
              }}
              disabled={startBusy !== null}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-emerald-500/40 hover:bg-accent/60 active:translate-y-0"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500 transition-transform group-hover:scale-105">
                <Phone size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Voice Call</p>
                <p className="truncate text-xs text-muted-foreground">Crystal-clear audio</p>
              </div>
            </button>

            <button
              onClick={() => {
                setTab('calls');
                if (selectedConv) startCall('video');
                else if (conversations[0]) {
                  setSelectedConv(conversations[0].id);
                  toast('Contact selected — click Video Call or choose another contact', 'info');
                } else {
                  toast('Add a contact first or create a call link', 'info');
                }
              }}
              disabled={startBusy !== null}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-accent/60 active:translate-y-0"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary transition-transform group-hover:scale-105">
                <Video size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Video Call</p>
                <p className="truncate text-xs text-muted-foreground">Adaptive up to 4K</p>
              </div>
            </button>

            <button
              onClick={createInstantLink}
              disabled={instantBusy}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-ring/40 hover:bg-accent/60 active:translate-y-0 disabled:opacity-60"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500 transition-transform group-hover:scale-105">
                <Link2 size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {instantBusy ? 'Creating…' : 'Create Call Link'}
                </p>
                <p className="truncate text-xs text-muted-foreground">Instant shareable room</p>
              </div>
            </button>

            <button
              onClick={() => setTab('meetings')}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-amber-500/40 hover:bg-accent/60 active:translate-y-0"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 transition-transform group-hover:scale-105">
                <CalendarClock size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Schedule Meeting</p>
                <p className="truncate text-xs text-muted-foreground">Plan & invite by email</p>
              </div>
            </button>
          </section>

          {/* Manual Join by Invite Link or Code */}
          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:px-5">
            <form onSubmit={joinByInviteLink} className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Link2 size={16} />
                </div>
                <div>
                  <p className="text-xs font-bold text-foreground">Join with Invite Link or Code</p>
                  <p className="text-[11px] text-muted-foreground">
                    Paste a meeting URL or token to verify &amp; join immediately.
                  </p>
                </div>
              </div>
              <div className="flex min-w-[240px] flex-1 items-center gap-2">
                <input
                  value={joinLinkInput}
                  onChange={(e) => setJoinLinkInput(e.target.value)}
                  placeholder="https://…/meeting/abc123 or invite code"
                  className={`${inputCls} flex-1`}
                />
                <Button type="submit" disabled={joinLinkBusy || !joinLinkInput.trim()} className="h-10 shrink-0 px-4">
                  <Video size={14} />
                  {joinLinkBusy ? 'Checking…' : 'Join Room'}
                </Button>
              </div>
            </form>
          </section>

          {tab === 'calls' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: Start a Call + Upcoming Meetings Preview */}
              <div className="space-y-6 lg:col-span-5">
                <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-foreground">Start a Call</h2>
                      <p className="text-xs text-muted-foreground">
                        Pick a conversation or create a link for anyone.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      disabled={instantBusy}
                      onClick={createInstantLink}
                      className="h-9 px-3 text-xs"
                    >
                      <Link2 size={14} /> {instantBusy ? 'Creating…' : 'New link'}
                    </Button>
                  </div>

                  {conversations.length > 0 ? (
                    <div className="mt-4 space-y-3">
                      <div className="relative">
                        <Search
                          size={14}
                          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                          value={contactQuery}
                          onChange={(e) => setContactQuery(e.target.value)}
                          placeholder="Search contacts or groups…"
                          className={`${inputCls} pl-9`}
                        />
                      </div>

                      <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                        {filteredConversations.length === 0 ? (
                          <div className="space-y-2 py-6 text-center">
                            <p className="text-xs text-muted-foreground">
                              No matching conversations.
                            </p>
                            {contactQuery.includes('/meeting/') && (
                              <Button
                                type="button"
                                onClick={() => {
                                  const raw = contactQuery.trim();
                                  const token = raw.split('/meeting/').pop()?.split(/[?#]/)[0] || raw;
                                  setJoinLinkInput(raw);
                                  setJoinLinkBusy(true);
                                  callService
                                    .resolveMeetingLink(token)
                                    .then((m) => joinMeeting(m))
                                    .catch((err) => toast(err?.message || 'Meeting link is invalid or expired', 'error'))
                                    .finally(() => setJoinLinkBusy(false));
                                }}
                                disabled={joinLinkBusy}
                                className="h-8 px-3 text-xs"
                              >
                                <Link2 size={12} /> Join pasted meeting link
                              </Button>
                            )}
                          </div>
                        ) : (
                          filteredConversations.map((c) => {
                            const name = convName(c);
                            const peer = convPeer(c);
                            const active = selectedConv === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setSelectedConv(c.id)}
                                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                                  active
                                    ? 'border-primary bg-primary/10 shadow-sm'
                                    : 'border-transparent bg-secondary/60 hover:border-border hover:bg-accent/70'
                                }`}
                              >
                                <Avatar
                                  name={name}
                                  src={peer?.avatarUrl}
                                  size={36}
                                  online={peer?.online}
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-medium text-foreground">
                                    {name}
                                  </p>
                                  <p className="truncate text-[11px] text-muted-foreground">
                                    {c.isGroup
                                      ? `${(c.members || []).length} members`
                                      : peer?.online
                                      ? 'Online'
                                      : 'Direct conversation'}
                                  </p>
                                </div>
                                {active && <Check size={16} className="shrink-0 text-primary" />}
                              </button>
                            );
                          })
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <button
                          type="button"
                          disabled={startBusy !== null || !selectedConv}
                          onClick={() => startCall('audio')}
                          className="flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-600 transition-all hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45 dark:text-emerald-400"
                        >
                          <Phone size={16} />
                          <span>{startBusy === 'audio' ? 'Calling…' : 'Voice Call'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={startBusy !== null || !selectedConv}
                          onClick={() => startCall('video')}
                          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Video size={16} />
                          <span>{startBusy === 'video' ? 'Starting…' : 'Video Call'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-border bg-secondary/40 p-5 text-center">
                      <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-primary">
                        <Users size={20} />
                      </div>
                      <p className="text-sm font-semibold text-foreground">No conversations yet</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Add a friend in Messages to start 1:1 calls, or generate an instant call link to invite anyone.
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <Button variant="secondary" onClick={() => navigate('/')} className="h-9 text-xs">
                          Go to Messages <ArrowRight size={13} />
                        </Button>
                        <Button onClick={createInstantLink} disabled={instantBusy} className="h-9 text-xs">
                          <Link2 size={13} /> {instantBusy ? 'Creating…' : 'Create call link'}
                        </Button>
                      </div>
                    </div>
                  )}

                  {instantMeeting && (
                    <div className="mt-4 space-y-3 rounded-xl border border-primary/30 bg-primary/10 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Sparkles size={13} className="text-primary" />
                            {instantMeeting.title}
                          </p>
                          <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                            {meetingLink(instantMeeting)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          onClick={() => copyMeetingLink(instantMeeting)}
                          className="h-8 px-3 text-xs"
                        >
                          <Copy size={12} /> Copy
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => shareMeeting(instantMeeting)}
                          className="h-8 px-3 text-xs"
                        >
                          <Share2 size={12} /> Share
                        </Button>
                        {(instantMeeting.conversationId || selectedConv) && (
                          <Button
                            variant="secondary"
                            onClick={() => sendLinkInChat(instantMeeting)}
                            className="h-8 px-3 text-xs"
                          >
                            <MessageSquare size={12} /> Send in Chat
                          </Button>
                        )}
                        <Button
                          onClick={() => joinMeeting(instantMeeting)}
                          className="ml-auto h-8 px-3 text-xs"
                        >
                          <Video size={12} /> Join now
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Upcoming Meetings Preview */}
                <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-foreground">Upcoming Meetings</h2>
                    <button
                      onClick={() => setTab('meetings')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      View all <ArrowRight size={12} />
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {loading ? (
                      <SkeletonRows count={2} />
                    ) : upcomingMeetings.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border bg-secondary/30 py-6 text-center text-xs text-muted-foreground">
                        No upcoming meetings scheduled.
                      </p>
                    ) : (
                      upcomingMeetings.slice(0, 3).map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {m.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {fmtTime(m.startTime)}
                            </p>
                          </div>
                          <Button
                            onClick={() => joinMeeting(m)}
                            className="h-8 shrink-0 px-3 text-xs"
                          >
                            Join
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Right Column: Recent Calls History */}
              <div className="lg:col-span-7">
                <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-foreground">Recent Calls</h2>
                      <p className="text-xs text-muted-foreground">
                        Incoming, outgoing, and missed call activity.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={loadAll}
                        disabled={loading}
                        title="Refresh recent calls"
                        aria-label="Refresh recent calls"
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-secondary text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                      </button>
                      <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-secondary p-1">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'voice', label: 'Voice' },
                        { id: 'video', label: 'Video' },
                        { id: 'missed', label: 'Missed' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setHistoryFilter(f.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            historyFilter === f.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                      </div>
                    </div>
                  </div>

                  <div className="relative mt-4">
                    <Search
                      size={14}
                      className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      placeholder="Filter call history by name…"
                      className={`${inputCls} pl-9`}
                    />
                  </div>

                  <div className="mt-4">
                    {loading ? (
                      <SkeletonRows count={4} />
                    ) : filteredHistory.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-12 text-center">
                        <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-muted-foreground">
                          <Phone size={20} />
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                          {history.length === 0 ? 'No call history yet' : 'No matching calls'}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {history.length === 0
                            ? 'Your voice and video calls will appear here.'
                            : 'Try clearing your search or switching filters.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredHistory.map((c) => {
                          const conv = conversations.find((x) => x.id === c.conversationId);
                          const peer = convPeer(conv);
                          const name = conv ? convName(conv) : c.callerName || 'Unknown';
                          const isMissed = Boolean(c.missed);
                          const isOutgoing = c.direction !== 'incoming';

                          return (
                            <div
                              key={c.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-secondary/40 px-4 py-3 transition-colors hover:border-border hover:bg-accent/50"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <Avatar name={name} src={peer?.avatarUrl} size={40} />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <p
                                      className={`truncate text-sm font-semibold ${
                                        isMissed ? 'text-destructive' : 'text-foreground'
                                      }`}
                                    >
                                      {name}
                                    </p>
                                    {!c.endedAt && (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                        Live
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                    <span className="inline-flex items-center gap-1">
                                      {isMissed ? (
                                        <PhoneMissed size={12} className="text-destructive" />
                                      ) : isOutgoing ? (
                                        <PhoneOutgoing size={12} className="text-emerald-500" />
                                      ) : (
                                        <PhoneIncoming size={12} className="text-primary" />
                                      )}
                                      {isMissed
                                        ? 'Missed'
                                        : isOutgoing
                                        ? 'Outgoing'
                                        : 'Incoming'}{' '}
                                      {c.callType === 'video' ? 'video' : 'voice'}
                                    </span>
                                    <span>·</span>
                                    <span>{fmtTime(c.startedAt)}</span>
                                    {c.durationSeconds > 0 && (
                                      <>
                                        <span>·</span>
                                        <span className="font-mono text-[11px]">
                                          {fmtDuration(c.durationSeconds)}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {c.conversationId && (
                                  <>
                                    <button
                                      onClick={() => startCall('audio', c.conversationId)}
                                      disabled={startBusy !== null}
                                      title="Call back (Voice)"
                                      aria-label={`Voice call ${name}`}
                                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:border-emerald-500/40 hover:text-emerald-500 disabled:opacity-45"
                                    >
                                      <Phone size={14} />
                                    </button>
                                    <button
                                      onClick={() => startCall('video', c.conversationId)}
                                      disabled={startBusy !== null}
                                      title="Call back (Video)"
                                      aria-label={`Video call ${name}`}
                                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-45"
                                    >
                                      <Video size={14} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          ) : (
            /* Meetings Tab */
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: Schedule a Meeting */}
              <div className="lg:col-span-5">
                <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <h2 className="text-base font-bold text-foreground">Schedule a Meeting</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Create a room link now or schedule for later and invite participants.
                  </p>

                  <form onSubmit={createMeeting} className="mt-4 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">
                        Meeting title
                      </label>
                      <input
                        value={meetingTitle}
                        onChange={(e) => setMeetingTitle(e.target.value)}
                        placeholder="e.g., Weekly Design Sync"
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-foreground">
                          Date & time
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {[
                            { label: 'In 30m', fn: () => defaultScheduleSlot(30) },
                            { label: 'In 1h', fn: () => defaultScheduleSlot(60) },
                            {
                              label: 'Tomorrow 10:00',
                              fn: () => {
                                const t = new Date();
                                t.setDate(t.getDate() + 1);
                                const pad = (n) => String(n).padStart(2, '0');
                                return {
                                  date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`,
                                  time: '10:00',
                                };
                              },
                            },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                const slot = preset.fn();
                                setMeetingDate(slot.date);
                                setMeetingClock(slot.time);
                              }}
                              className="rounded-lg border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <input
                          type="date"
                          value={meetingDate}
                          onChange={(e) => setMeetingDate(e.target.value)}
                          required
                          aria-label="Meeting date"
                          className={`${inputCls} [color-scheme:light_dark]`}
                        />
                        <input
                          type="time"
                          value={meetingClock}
                          onChange={(e) => setMeetingClock(e.target.value)}
                          required
                          aria-label="Meeting time"
                          className={`${inputCls} [color-scheme:light_dark]`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">
                        Link to conversation <span className="text-muted-foreground">(optional)</span>
                      </label>
                      <select
                        value={meetingConv}
                        onChange={(e) => setMeetingConv(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Personal room (invite via link or email)</option>
                        {conversations.map((c) => (
                          <option key={c.id} value={c.id}>
                            {convName(c)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <Button type="submit" disabled={creatingMeeting} className="h-11 w-full">
                      <CalendarClock size={16} />
                      {creatingMeeting ? 'Scheduling…' : 'Create Meeting'}
                    </Button>
                  </form>
                </section>
              </div>

              {/* Right Column: Upcoming & Past Meetings */}
              <div className="space-y-6 lg:col-span-7">
                <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-foreground">Upcoming Meetings</h2>
                      <p className="text-xs text-muted-foreground">
                        Active and scheduled rooms you host or were invited to.
                      </p>
                    </div>
                    <div className="relative w-full sm:w-56">
                      <Search
                        size={14}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                      />
                      <input
                        value={meetingQuery}
                        onChange={(e) => setMeetingQuery(e.target.value)}
                        placeholder="Search meetings…"
                        className={`${inputCls} h-9 pl-9 text-xs`}
                      />
                    </div>
                  </div>

                  {loading ? (
                    <SkeletonRows count={3} />
                  ) : upcomingMeetings.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-10 text-center">
                      <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-primary">
                        <CalendarClock size={20} />
                      </div>
                      <p className="text-sm font-semibold text-foreground">No upcoming meetings</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Schedule one on the left or create an instant call link.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">{upcomingMeetings.map(renderMeetingCard)}</div>
                  )}
                </section>

                {instantMeetings.length > 0 && (
                  <section className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                    <div>
                      <h2 className="text-sm font-bold text-foreground">Active Instant Links</h2>
                      <p className="text-xs text-muted-foreground">
                        Ad-hoc links expire automatically after 15 minutes if unused or once everyone leaves.
                      </p>
                    </div>
                    <div className="space-y-2.5">{instantMeetings.map(renderMeetingCard)}</div>
                  </section>
                )}

                <section className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-foreground">Meeting History</h2>
                    <span className="text-xs text-muted-foreground">{pastMeetings.length}</span>
                  </div>
                  {pastMeetings.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      Ended and expired meetings will appear here.
                    </p>
                  ) : (
                    <div className="space-y-2.5">{pastMeetings.map(renderMeetingCard)}</div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
