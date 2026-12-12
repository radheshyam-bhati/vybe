import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Search,
  UserPlus,
  Mail,
  Send,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Users,
  Sparkles,
  Link2,
  Copy,
  Share2,
} from 'lucide-react';
import { friendService } from '../../services/friend.service.js';
import { invitationService } from '../../services/invitation.service.js';
import { conversationService } from '../../services/conversation.service.js';
import { useConversationStore } from '../../store/conversationStore.js';
import { useFriendStore } from '../../store/friendStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Avatar from '../ui/Avatar.jsx';
import Button from '../ui/Button.jsx';
import Spinner from '../ui/Spinner.jsx';

export default function InvitePeopleModal({ onClose, initialTab = 'discover' }) {
  const navigate = useNavigate();
  const toast = useUiStore((s) => s.toast);
  const loadFriends = useFriendStore((s) => s.load);

  const [tab, setTab] = useState(initialTab); // 'discover' | 'email' | 'sent'

  // Search existing Vybe users
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [discoverUsers, setDiscoverUsers] = useState([]);
  const [searching, setSearching] = useState(false);

  // Email invite / lookup
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [matchedUser, setMatchedUser] = useState(null);

  // Direct copy-paste chat invite link
  const [chatLink, setChatLink] = useState('');
  const [chatLinkNote, setChatLinkNote] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);

  // Sent invitations list
  const [invitations, setInvitations] = useState([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadInvitations = async () => {
    setLoadingInvites(true);
    try {
      const list = await invitationService.list();
      setInvitations(Array.isArray(list) ? list : []);
    } catch {
      setInvitations([]);
    } finally {
      setLoadingInvites(false);
    }
  };

  useEffect(() => {
    loadInvitations();
    friendService.discover()
      .then((users) => setDiscoverUsers(Array.isArray(users) ? users : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim().replace(/^@+/, '');
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await friendService.search(q);
        setSearchResults(Array.isArray(res) ? res : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const sendFriendRequest = async (userId) => {
    try {
      await friendService.sendRequest(userId);
      toast('Connection request sent', 'success');
      loadFriends();
      if (matchedUser?.id === userId) {
        setMatchedUser({ ...matchedUser, connectionStatus: 'REQUEST_SENT' });
      }
    } catch (e) {
      toast(e.message || 'Could not send request', 'error');
    }
  };

  const openChat = async (userId) => {
    try {
      const [conv] = await Promise.all([
        conversationService.create(userId),
        friendService.sendRequest(userId).catch(() => {}),
      ]);
      useConversationStore.getState().upsert(conv);
      useConversationStore.getState().setActive(conv.id);
      loadFriends();
      onClose();
      navigate('/');
    } catch (e) {
      toast(e.message || 'Could not open conversation', 'error');
    }
  };

  const generateChatLink = async () => {
    setLinkBusy(true);
    try {
      const res = await invitationService.createLink(chatLinkNote);
      const url = res?.joinUrl ? `${window.location.origin}${res.joinUrl}` : '';
      if (url) {
        setChatLink(url);
        await navigator.clipboard?.writeText(url).catch(() => {});
        toast('Chat invite link created and copied to clipboard', 'success');
        loadInvitations();
      }
    } catch (e) {
      toast(e?.message || 'Could not create chat invite link', 'error');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleEmailInvite = async (e) => {
    e.preventDefault();
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      toast('Enter a valid email address', 'error');
      return;
    }
    setInviteBusy(true);
    setMatchedUser(null);
    try {
      const res = await invitationService.inviteOrLookup(clean, message);
      if (res?.exists && res?.user) {
        setMatchedUser(res.user);
        toast('This person is already on Vybe!', 'info');
      } else {
        toast(
          res?.emailSent
            ? `Invitation email sent to ${clean}`
            : `Invitation created for ${clean}`,
          'success'
        );
        setEmail('');
        setMessage('');
        await loadInvitations();
        setTab('sent');
      }
    } catch (err) {
      toast(err.message || 'Could not send invitation', 'error');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleResend = async (id) => {
    setActionBusyId(id);
    try {
      await invitationService.resend(id);
      toast('Invitation resent', 'success');
      await loadInvitations();
    } catch (e) {
      toast(e.message || 'Could not resend invitation', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancel = async (id) => {
    setActionBusyId(id);
    try {
      await invitationService.cancel(id);
      toast('Invitation cancelled', 'success');
      await loadInvitations();
    } catch (e) {
      toast(e.message || 'Could not cancel invitation', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <UserPlus size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">Find & Invite People</h2>
              <p className="text-[11px] text-muted-foreground">
                Connect with Vybe users or invite friends by email.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border bg-secondary/50 px-5 py-2">
          {[
            { id: 'discover', label: 'Find People', Icon: Search },
            { id: 'link', label: 'Invite Link', Icon: Link2 },
            { id: 'email', label: 'Email', Icon: Mail },
            { id: 'sent', label: `Sent (${invitations.length})`, Icon: Send },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === id
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="max-h-[70vh] overflow-y-auto p-5">
          {tab === 'discover' && (
            <div className="space-y-4">
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by display name, username, or email…"
                  autoFocus
                  className="h-10 w-full rounded-xl border border-border bg-input pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                />
              </div>

              {searching ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : query.trim().replace(/^@+/, '').length < 2 ? (
                discoverUsers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-8 text-center">
                    <Users size={22} className="mx-auto mb-2 text-muted-foreground" />
                    <p className="text-xs font-medium text-foreground">Search Vybe directory</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Type at least 2 characters, or switch to{' '}
                      <button
                        type="button"
                        onClick={() => setTab('email')}
                        className="font-semibold text-primary hover:underline"
                      >
                        Invite by Email
                      </button>{' '}
                      if they aren&apos;t on Vybe yet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      People on Vybe
                    </p>
                    {discoverUsers.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={u.displayName || u.username} src={u.avatarUrl} size={38} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {u.displayName || u.username}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">@{u.username}</p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {u.friend ? (
                            <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-500">
                              Connected
                            </span>
                          ) : u.hasPendingRequest ? (
                            <span className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                              Pending
                            </span>
                          ) : (
                            <Button
                              variant="secondary"
                              onClick={() => sendFriendRequest(u.id)}
                              className="h-8 px-2.5 text-xs"
                            >
                              <UserPlus size={13} /> Add
                            </Button>
                          )}
                          <Button
                            onClick={() => openChat(u.id)}
                            className="h-8 px-2.5 text-xs"
                          >
                            <MessageSquare size={13} /> Chat
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : searchResults.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-8 text-center">
                  <p className="text-xs font-semibold text-foreground">No users found for &ldquo;{query}&rdquo;</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Want to bring them onto Vybe?
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      if (query.includes('@')) setEmail(query.trim());
                      setTab('email');
                    }}
                    className="mt-3 h-8 px-3 text-xs"
                  >
                    <Mail size={13} /> Invite via Email
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {searchResults.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={u.displayName || u.username} src={u.avatarUrl} size={38} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {u.displayName || u.username}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">@{u.username}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {u.friend ? (
                          <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-500">
                            Connected
                          </span>
                        ) : u.hasPendingRequest ? (
                          <span className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                            Pending
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            onClick={() => sendFriendRequest(u.id)}
                            className="h-8 px-2.5 text-xs"
                          >
                            <UserPlus size={13} /> Add
                          </Button>
                        )}
                        <Button
                          onClick={() => openChat(u.id)}
                          className="h-8 px-2.5 text-xs"
                        >
                          <MessageSquare size={13} /> Chat
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'link' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-secondary/40 p-4">
                <p className="text-xs font-semibold text-foreground">
                  Share a direct Chat Invite Link
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Copy and paste this link anywhere (WhatsApp, SMS, Telegram). Anyone who opens it connects with you and opens a direct chat for messaging and calls.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Optional welcome note
                </label>
                <input
                  value={chatLinkNote}
                  onChange={(e) => setChatLinkNote(e.target.value)}
                  placeholder="Hey! Click this link to chat & call on Vybe."
                  className="h-10 w-full rounded-xl border border-border bg-input px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                />
              </div>

              <Button
                type="button"
                onClick={generateChatLink}
                disabled={linkBusy}
                className="h-10 w-full"
              >
                <Link2 size={14} />
                {linkBusy ? 'Creating link…' : chatLink ? 'Generate New Chat Link' : 'Create & Copy Chat Link'}
              </Button>

              {chatLink && (
                <div className="space-y-2.5 rounded-xl border border-primary/30 bg-primary/10 p-3.5">
                  <p className="text-[11px] font-semibold text-primary">Ready to share</p>
                  <p className="break-all rounded-lg border border-border bg-card px-3 py-2 font-mono text-[11px] text-foreground">
                    {chatLink}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(chatLink).catch(() => {});
                        toast('Chat invite link copied', 'success');
                      }}
                      className="h-8 flex-1 text-xs"
                    >
                      <Copy size={13} /> Copy Link
                    </Button>
                    {typeof navigator !== 'undefined' && navigator.share && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                          navigator.share({
                            title: 'Chat with me on Vybe',
                            text: chatLinkNote || 'Join me on Vybe to chat and call!',
                            url: chatLink,
                          }).catch(() => {})
                        }
                        className="h-8 flex-1 text-xs"
                      >
                        <Share2 size={13} /> Share
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'email' && (
            <div className="space-y-4">
              <form onSubmit={handleEmailInvite} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Recipient email address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="friend@example.com"
                    className="h-10 w-full rounded-xl border border-border bg-input px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Personal message <span className="text-muted-foreground">(optional)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Hey! Join me on Vybe for encrypted chats and video calls."
                    className="w-full rounded-xl border border-border bg-input p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none"
                  />
                </div>
                <Button type="submit" disabled={inviteBusy} className="h-10 w-full">
                  <Send size={14} />
                  {inviteBusy ? 'Checking & sending…' : 'Check Email & Send Invitation'}
                </Button>
              </form>

              {matchedUser && (
                <div className="rounded-xl border border-primary/30 bg-primary/10 p-4">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Sparkles size={13} /> Already on Vybe
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={matchedUser.displayName || matchedUser.username}
                        src={matchedUser.avatarUrl}
                        size={40}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {matchedUser.displayName}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{matchedUser.username}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {matchedUser.connectionStatus !== 'CONNECTED' && matchedUser.connectionStatus !== 'REQUEST_SENT' && (
                        <Button
                          variant="secondary"
                          onClick={() => sendFriendRequest(matchedUser.id)}
                          className="h-8 px-2.5 text-xs"
                        >
                          <UserPlus size={13} /> Add
                        </Button>
                      )}
                      {matchedUser.connectionStatus === 'REQUEST_SENT' && (
                        <span className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground">
                          Requested
                        </span>
                      )}
                      <Button onClick={() => openChat(matchedUser.id)} className="h-8 px-3 text-xs">
                        <MessageSquare size={13} /> Chat
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'sent' && (
            <div className="space-y-2.5">
              {loadingInvites ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : invitations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-8 text-center">
                  <Mail size={22} className="mx-auto mb-2 text-muted-foreground" />
                  <p className="text-xs font-semibold text-foreground">No invitations sent yet</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Invite friends who aren&apos;t on Vybe yet from the Invite by Email tab.
                  </p>
                </div>
              ) : (
                invitations.map((inv) => {
                  const status = inv.status;
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {inv.recipientEmail}
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              status === 'ACCEPTED'
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : status === 'PENDING'
                                ? 'bg-primary/15 text-primary'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {status === 'ACCEPTED' ? (
                              <CheckCircle2 size={10} />
                            ) : status === 'PENDING' ? (
                              <Clock size={10} />
                            ) : (
                              <XCircle size={10} />
                            )}
                            {status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          Sent {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString() : 'recently'}
                        </p>
                      </div>

                      {(status === 'PENDING' || status === 'EXPIRED') && (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleResend(inv.id)}
                            disabled={actionBusyId === inv.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                            title="Resend invitation"
                          >
                            <RefreshCw size={11} /> Resend
                          </button>
                          {status === 'PENDING' && (
                            <button
                              onClick={() => handleCancel(inv.id)}
                              disabled={actionBusyId === inv.id}
                              className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
