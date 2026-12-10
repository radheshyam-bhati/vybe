import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, ShieldCheck, Key, Video, FileText, CalendarClock, Users, UserPlus,
  Link2, Check, Trash2, ShieldBan, Flag, Search, Loader2, ChevronDown,
  MicOff, AlertTriangle, MoreHorizontal, Tag, Pencil
} from 'lucide-react';
import { useConversationStore, activeConversation } from '../../store/conversationStore.js';
import { useMessageStore } from '../../store/messageStore.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { callService } from '../../services/call.service.js';
import { mediaService } from '../../services/media.service.js';
import { conversationService } from '../../services/conversation.service.js';
import { friendService } from '../../services/friend.service.js';
import { reportService } from '../../services/report.service.js';
import { moderationService } from '../../services/moderation.service.js';
import { roleService } from '../../services/role.service.js';
import { cryptoService } from '../../services/crypto.service.js';
import { useCallStore } from '../../store/callStore.js';
import { useFriendStore } from '../../store/friendStore.js';
import Avatar from '../ui/Avatar.jsx';
import UserCardModal from '../user/UserCardModal.jsx';

function fmtWhen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' +
        d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const TIMER_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 86400, label: '24 hours' },
  { value: 604800, label: '7 days' },
  { value: 2592000, label: '30 days' }
];

function Section({ icon: Icon, title, children }) {
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <Icon size={13} className="text-muted-foreground" />
        {title}
      </h4>
      {children}
    </div>
  );
}

/**
 * Right-hand context rail: peer summary, group management (members, invite
 * link, disappearing messages), shared files from real message history,
 * upcoming meetings and peer safety actions.
 */
export default function ContextPanel({ onClose }) {
  const me = useAuthStore((s) => s.user);
  const conversation = useConversationStore(activeConversation);
  const convMessages = useMessageStore((s) =>
    conversation?.id ? s.byConversation[conversation.id] : undefined
  );
  const toast = useUiStore((s) => s.toast);
  const friends = useFriendStore((s) => s.friends);
  const [meetings, setMeetings] = useState([]);
  const [profileUser, setProfileUser] = useState(null);
  const [inviteUrl, setInviteUrl] = useState(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState([]);
  const [memberSearching, setMemberSearching] = useState(false);
  const [busyMember, setBusyMember] = useState(null);
  const [memberMenu, setMemberMenu] = useState(null); // userId with open action menu
  const [roles, setRoles] = useState([]);
  const [mutes, setMutes] = useState([]);
  const [roleForm, setRoleForm] = useState({ name: '', color: '#6366f1' });
  const [nickname, setNickname] = useState('');
  const [nicknameBusy, setNicknameBusy] = useState(false);
  const searchTimer = useRef(null);

  useEffect(() => {
    callService
      .listMeetings()
      .then((m) => setMeetings(Array.isArray(m) ? m : []))
      .catch(() => setMeetings([]));
  }, []);

  const isGroup = !!conversation?.isGroup;
  const members = conversation?.members || [];
  const other = members.find((m) => m.id !== me?.id);
  const myMembership = members.find((m) => m.id === me?.id);
  const canModerate = ['ADMIN', 'MODERATOR'].includes(myMembership?.role);
  const peerFriend = friends.find((f) => f.id === other?.id);
  const name =
    conversation?.name || other?.displayName || other?.name || 'No conversation selected';

  // Load group roles + active mutes when a group conversation is open.
  useEffect(() => {
    setMemberMenu(null);
    setRoles([]);
    setMutes([]);
    if (!isGroup || !conversation?.id) return;
    roleService
      .list(conversation.id)
      .then((r) => setRoles(Array.isArray(r) ? r : []))
      .catch(() => setRoles([]));
    moderationService
      .mutes(conversation.id)
      .then((m) => setMutes(Array.isArray(m) ? m : []))
      .catch(() => setMutes([]));
  }, [isGroup, conversation?.id]);

  useEffect(() => {
    setNickname(peerFriend?.nickname || '');
  }, [peerFriend?.nickname, other?.id]);
  const upcoming = meetings.filter(
    (m) => m.status === 'SCHEDULED' || m.status === 'LIVE' || !m.status
  );

  // Shared files = real file messages in this conversation's history.
  const sharedFiles = useMemo(
    () => (convMessages || []).filter((m) => m.fileId || m.type === 'file').slice(-10).reverse(),
    [convMessages]
  );

  const joinMeeting = async (meeting) => {
    try {
      const room = 'meeting-' + meeting.id;
      await mediaService.joinMeetingRoom(room, { title: meeting.title });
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

  const generateInvite = async () => {
    setInviteBusy(true);
    try {
      const res = await conversationService.invite(conversation.id);
      const data = res?.data || res;
      const path = data?.url || `/join?code=${data?.token}`;
      setInviteUrl(`${window.location.origin}${path}`);
    } catch (e) {
      toast(e.message || 'Could not create invite link', 'error');
    } finally {
      setInviteBusy(false);
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast('Invite link copied', 'success');
    } catch {
      toast('Could not copy link', 'error');
    }
  };

  const setTimer = async (seconds) => {
    try {
      await conversationService.setDisappearTimer(conversation.id, seconds);
      useConversationStore.getState().upsert({
        ...conversation,
        disappearTimer: seconds
      });
      toast(seconds > 0 ? 'Disappearing messages enabled' : 'Disappearing messages disabled', 'success');
    } catch (e) {
      toast(e.message || 'Could not update timer', 'error');
    }
  };

  // Debounced member search for "add member"
  useEffect(() => {
    clearTimeout(searchTimer.current);
    if (!memberQuery.trim() || memberQuery.trim().length < 2) {
      setMemberResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setMemberSearching(true);
      try {
        const users = await friendService.search(memberQuery.trim());
        const existing = new Set(members.map((m) => m.id));
        setMemberResults((Array.isArray(users) ? users : []).filter((u) => !existing.has(u.id)));
      } catch {
        setMemberResults([]);
      } finally {
        setMemberSearching(false);
      }
    }, 250);
    return () => clearTimeout(searchTimer.current);
  }, [memberQuery, members]);

  const addMember = async (u) => {
    setBusyMember(u.id);
    try {
      await conversationService.addMember(conversation.id, u.id);
      const conv = await conversationService.get(conversation.id);
      useConversationStore.getState().upsert(conv);
      setMemberQuery('');
      setMemberResults([]);
      toast('Member added', 'success');
    } catch (e) {
      toast(e.message || 'Could not add member', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const removeMember = async (m) => {
    if (!window.confirm(`Remove ${m.displayName || 'this member'} from the group?`)) return;
    setBusyMember(m.id);
    try {
      await conversationService.removeMember(conversation.id, m.id);
      const conv = await conversationService.get(conversation.id);
      useConversationStore.getState().upsert(conv);
      toast('Member removed', 'success');
    } catch (e) {
      toast(e.message || 'Could not remove member', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const peerAction = async (fn, okMsg) => {
    try {
      await fn();
      toast(okMsg, 'success');
    } catch (e) {
      toast(e.message || 'Action failed', 'error');
    }
  };

  const refreshGroupExtras = async () => {
    try {
      const [r, m] = await Promise.all([
        roleService.list(conversation.id).catch(() => []),
        moderationService.mutes(conversation.id).catch(() => [])
      ]);
      setRoles(Array.isArray(r) ? r : []);
      setMutes(Array.isArray(m) ? m : []);
    } catch { /* non-fatal */ }
  };

  const muteMember = async (m, durationMinutes) => {
    const reason = window.prompt(`Mute ${m.displayName} — reason (optional):`, '') ?? null;
    if (reason === null) return;
    setBusyMember(m.id);
    try {
      await moderationService.mute(m.id, conversation.id, { reason, durationMinutes });
      toast(`${m.displayName} muted`, 'success');
      setMemberMenu(null);
      refreshGroupExtras();
    } catch (e) {
      toast(e.message || 'Could not mute member', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const unmuteMember = async (m) => {
    setBusyMember(m.id);
    try {
      await moderationService.unmute(m.id, conversation.id);
      toast(`${m.displayName} unmuted`, 'success');
      setMemberMenu(null);
      refreshGroupExtras();
    } catch (e) {
      toast(e.message || 'Could not unmute member', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const warnMember = async (m) => {
    const reason = window.prompt(`Warn ${m.displayName} — reason:`, '');
    if (reason === null || !reason.trim()) return;
    setBusyMember(m.id);
    try {
      await moderationService.warn(m.id, { groupId: conversation.id, reason: reason.trim() });
      toast(`Warning issued to ${m.displayName}`, 'success');
      setMemberMenu(null);
    } catch (e) {
      toast(e.message || 'Could not warn member', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const assignRole = async (m, roleId) => {
    setBusyMember(m.id);
    try {
      await roleService.assign(conversation.id, m.id, roleId || null);
      const conv = await conversationService.get(conversation.id);
      useConversationStore.getState().upsert(conv);
      toast('Role updated', 'success');
      refreshGroupExtras();
    } catch (e) {
      toast(e.message || 'Could not assign role', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const createRole = async (e) => {
    e.preventDefault();
    if (!roleForm.name.trim()) return;
    try {
      await roleService.create(conversation.id, roleForm);
      setRoleForm({ name: '', color: '#6366f1' });
      toast('Role created', 'success');
      refreshGroupExtras();
    } catch (err) {
      toast(err.message || 'Could not create role', 'error');
    }
  };

  const deleteRole = async (roleId) => {
    try {
      await roleService.remove(conversation.id, roleId);
      toast('Role deleted', 'success');
      refreshGroupExtras();
    } catch (e) {
      toast(e.message || 'Could not delete role', 'error');
    }
  };

  const roleNameFor = (roleId) => roles.find((r) => r.id === roleId)?.name || null;
  const activeMuteFor = (userId) =>
    mutes.find((m) => m.userId === userId && new Date(m.expiresAt) > new Date());

  const saveNickname = async () => {
    if (!other) return;
    setNicknameBusy(true);
    try {
      await friendService.setNickname(other.id, nickname.trim());
      const { load } = useFriendStore.getState();
      load?.();
      toast('Nickname saved', 'success');
    } catch (e) {
      toast(e.message || 'Could not save nickname', 'error');
    } finally {
      setNicknameBusy(false);
    }
  };

  const openFile = async (m) => {
    try {
      const url = await cryptoService.getDecryptedFileUrl(
        conversation.id,
        m.senderId === me?.id ? members.find((x) => x.id !== me?.id)?.id : m.senderId,
        m.fileId,
        m.fileName,
        m.mimeType,
        m.wrappedKey,
        m.fileIv
      );
      if (url) window.open(url, '_blank', 'noopener');
      else toast('Could not decrypt file', 'error');
    } catch {
      toast('Could not open file', 'error');
    }
  };

  return (
    <aside className="hidden w-80 shrink-0 flex-col border-l border-border bg-secondary lg:flex">
      <div className="flex items-center justify-between border-b border-border p-4">
        <h3 className="font-heading text-xs font-bold tracking-wider text-muted-foreground uppercase">
          Session Context
        </h3>
        <button
          onClick={onClose}
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        {/* Peer / group card */}
        {conversation && (
          <div className="space-y-3">
            <button
              onClick={() => other && setProfileUser(other)}
              className="flex w-full items-center gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:bg-accent/40"
            >
              <Avatar
                name={name}
                src={conversation.isGroup ? undefined : other?.avatarUrl}
                size={40}
                online={conversation.isGroup ? undefined : other?.online}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{name}</p>
                <p className="flex items-center gap-1 text-[10px] text-emerald-500">
                  <ShieldCheck size={10} />
                  {isGroup
                    ? `${members.length} members`
                    : other?.online
                      ? 'Active now'
                      : 'Offline'}
                </p>
              </div>
              {!isGroup && <ChevronDown size={12} className="text-muted-foreground" />}
            </button>

            <div className="rounded-lg border border-border bg-accent p-3">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Key size={14} className="text-primary" />
                <span>Encryption</span>
              </h4>
              <p className="mt-1 text-[10px] leading-relaxed text-accent-foreground">
                {isGroup
                  ? 'Group messages are delivered over the secure channel. Verify member identities before sharing sensitive information.'
                  : 'Messages in this conversation are sealed with end-to-end encryption. Only you and the recipient can read them.'}
              </p>
            </div>
          </div>
        )}

        {/* Group management */}
        {isGroup && conversation && (
          <Section icon={Users} title={`Members (${members.length})`}>
            <div className="space-y-1">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/50"
                >
                  <Avatar name={m.displayName} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-foreground">
                      {m.displayName}
                      {m.id === me?.id && <span className="text-muted-foreground"> (you)</span>}
                      {roleNameFor(m.roleId) && (
                        <span
                          className="ml-1.5 rounded px-1 py-px text-[8px] font-bold tracking-wider uppercase"
                          style={{
                            color: roles.find((r) => r.id === m.roleId)?.color || 'var(--primary)',
                            backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)'
                          }}
                        >
                          {roleNameFor(m.roleId)}
                        </span>
                      )}
                      {activeMuteFor(m.id) && (
                        <span className="ml-1.5 rounded bg-destructive/10 px-1 py-px text-[8px] font-bold tracking-wider text-destructive uppercase">
                          Muted
                        </span>
                      )}
                    </p>
                    {m.role && m.role !== 'MEMBER' && !m.roleId && (
                      <p className="text-[9px] tracking-wider text-muted-foreground uppercase">{m.role}</p>
                    )}
                  </div>
                  {m.id !== me?.id && canModerate && (
                    <div className="relative">
                      <button
                        onClick={() => setMemberMenu(memberMenu === m.id ? null : m.id)}
                        className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        title="Member actions"
                      >
                        {busyMember === m.id ? <Loader2 size={12} className="animate-spin" /> : <MoreHorizontal size={13} />}
                      </button>
                      {memberMenu === m.id && (
                        <div className="absolute top-full right-0 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-border bg-popover py-1 shadow-xl">
                          {roles.length > 0 && (
                            <div className="border-b border-border px-2 py-1.5">
                              <p className="mb-1 text-[9px] font-bold tracking-wider text-muted-foreground uppercase">Assign role</p>
                              <select
                                value={m.roleId || ''}
                                disabled={busyMember === m.id}
                                onChange={(e) => assignRole(m, e.target.value || null)}
                                className="w-full rounded border border-border bg-input px-1.5 py-1 text-[10px] text-foreground outline-none"
                              >
                                <option value="">None</option>
                                {roles.map((r) => (
                                  <option key={r.id} value={r.id}>{r.name}</option>
                                ))}
                              </select>
                            </div>
                          )}
                          {activeMuteFor(m.id) ? (
                            <button
                              onClick={() => unmuteMember(m)}
                              disabled={busyMember === m.id}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                            >
                              <MicOff size={11} className="rotate-180" /> Unmute
                            </button>
                          ) : (
                            [
                              { label: 'Mute 1 hour', mins: 60 },
                              { label: 'Mute 24 hours', mins: 1440 },
                              { label: 'Mute 7 days', mins: 10080 }
                            ].map((o) => (
                              <button
                                key={o.mins}
                                onClick={() => muteMember(m, o.mins)}
                                disabled={busyMember === m.id}
                                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                              >
                                <MicOff size={11} /> {o.label}
                              </button>
                            ))
                          )}
                          <button
                            onClick={() => warnMember(m)}
                            disabled={busyMember === m.id}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                          >
                            <AlertTriangle size={11} /> Warn
                          </button>
                          <button
                            onClick={() => { setMemberMenu(null); removeMember(m); }}
                            disabled={busyMember === m.id}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                          >
                            <Trash2 size={11} /> Remove
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add member */}
            <div className="relative pt-1">
              <Search size={12} className="absolute top-3.5 left-2.5 text-muted-foreground" />
              <input
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Add member by name…"
                className="w-full rounded-lg border border-border bg-input py-1.5 pr-2 pl-8 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring"
              />
              {memberQuery.trim().length >= 2 && (
                <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-border bg-popover shadow-xl">
                  {memberSearching ? (
                    <p className="px-3 py-2 text-[11px] text-muted-foreground">Searching…</p>
                  ) : memberResults.length === 0 ? (
                    <p className="px-3 py-2 text-[11px] text-muted-foreground">No users found</p>
                  ) : (
                    memberResults.slice(0, 5).map((u) => (
                      <button
                        key={u.id}
                        onClick={() => addMember(u)}
                        disabled={busyMember === u.id}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                      >
                        <Avatar name={u.displayName} src={u.avatarUrl} size={22} />
                        <span className="min-w-0 flex-1 truncate">{u.displayName}</span>
                        <span className="text-muted-foreground">@{u.username}</span>
                        {busyMember === u.id ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <UserPlus size={11} />
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Invite link */}
            <div className="space-y-1.5 pt-1">
              {inviteUrl ? (
                <div className="flex items-center gap-1.5">
                  <input
                    readOnly
                    value={inviteUrl}
                    onFocus={(e) => e.target.select()}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-input px-2 py-1.5 font-mono text-[10px] text-foreground outline-none"
                  />
                  <button
                    onClick={copyInvite}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2 py-1.5 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <Check size={11} /> Copy
                  </button>
                </div>
              ) : (
                <button
                  onClick={generateInvite}
                  disabled={inviteBusy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-accent px-3 py-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
                >
                  {inviteBusy ? <Loader2 size={12} className="animate-spin" /> : <Link2 size={12} />}
                  Generate invite link
                </button>
              )}
            </div>

            {/* Disappearing messages */}
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Disappearing messages
              </p>
              <div className="flex flex-wrap gap-1.5">
                {TIMER_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => setTimer(o.value)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                      (conversation.disappearTimer || 0) === o.value
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border bg-accent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </Section>
        )}

        {/* Group roles (moderators only) */}
        {isGroup && canModerate && (
          <Section icon={Tag} title="Roles">
            <div className="space-y-1">
              {roles.length === 0 && (
                <p className="rounded-lg border border-border bg-background p-2.5 text-[11px] text-muted-foreground">
                  No custom roles yet.
                </p>
              )}
              {roles.map((r) => (
                <div key={r.id} className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: r.color || '#6366f1' }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">{r.name}</span>
                  <button
                    onClick={() => deleteRole(r.id)}
                    className="rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive"
                    title="Delete role"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={createRole} className="flex items-center gap-1.5 pt-1">
              <input
                type="color"
                value={roleForm.color}
                onChange={(e) => setRoleForm((f) => ({ ...f, color: e.target.value }))}
                className="h-7 w-8 shrink-0 cursor-pointer rounded border border-border bg-input p-0.5"
                title="Role color"
              />
              <input
                value={roleForm.name}
                onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="New role name…"
                className="min-w-0 flex-1 rounded-lg border border-border bg-input px-2 py-1.5 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring"
              />
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Add
              </button>
            </form>
          </Section>
        )}

        {/* Peer safety actions (DM only) */}
        {!isGroup && other && (
          <Section icon={ShieldBan} title="Safety">
            <div className="mb-2 space-y-1.5">
              <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                <Pencil size={10} /> Nickname
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={`Nickname for ${other.displayName || 'peer'}`}
                  maxLength={50}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-input px-2 py-1.5 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
                <button
                  onClick={saveNickname}
                  disabled={nicknameBusy}
                  className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {nicknameBusy ? '…' : 'Save'}
                </button>
              </div>
              {peerFriend?.nickname && (
                <p className="text-[9px] text-muted-foreground">Shown as “{peerFriend.nickname}” in your contacts.</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => peerAction(() => friendService.block(other.id), 'User blocked')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-accent px-2 py-2 text-[10px] font-semibold text-foreground transition-colors hover:bg-zinc-800"
              >
                <ShieldBan size={11} /> Block
              </button>
              <button
                onClick={() =>
                  peerAction(
                    () => reportService.reportUser({ reportedUserId: other.id, reasonCategory: 'Reported from chat', description: '' }),
                    'Report submitted'
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-accent px-2 py-2 text-[10px] font-semibold text-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Flag size={11} /> Report
              </button>
            </div>
          </Section>
        )}

        {/* Upcoming Meetings */}
        <Section icon={CalendarClock} title="Upcoming Meetings">
          {upcoming.length === 0 ? (
            <p className="rounded-lg border border-border bg-background p-3 text-[11px] text-muted-foreground">
              No upcoming meetings.
            </p>
          ) : (
            upcoming.slice(0, 5).map((m) => (
              <div key={m.id} className="space-y-2 rounded-lg border border-border bg-accent p-3">
                <div className="flex items-center justify-between">
                  <span className="rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                    Meeting
                  </span>
                  <span className="font-mono text-[10px] text-accent-foreground">
                    {fmtWhen(m.startTime)}
                  </span>
                </div>
                <p className="text-xs font-medium text-foreground">{m.title}</p>
                <div className="flex items-center justify-end pt-1">
                  <button
                    onClick={() => joinMeeting(m)}
                    className="flex items-center gap-1 rounded bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <Video size={10} />
                    Join Call
                  </button>
                </div>
              </div>
            ))
          )}
        </Section>

        {/* Shared files */}
        <Section icon={FileText} title={`Shared Files (${sharedFiles.length})`}>
          {sharedFiles.length === 0 ? (
            <p className="rounded-lg border border-border bg-background p-3 text-[11px] text-muted-foreground">
              No files shared in this conversation yet.
            </p>
          ) : (
            <div className="space-y-1">
              {sharedFiles.map((m) => (
                <button
                  key={m.id}
                  onClick={() => openFile(m)}
                  className="flex w-full items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-left transition-colors hover:bg-accent/50"
                >
                  <FileText size={13} className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                    {m.fileName || 'Attachment'}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
                    {m.senderName || ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Section>
      </div>

      {profileUser && (
        <UserCardModal user={profileUser} onClose={() => setProfileUser(null)} />
      )}
    </aside>
  );
}
