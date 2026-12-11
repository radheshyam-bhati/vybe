import { useState } from 'react';
import { Search, Video, Phone, Info, ChevronLeft, UserPlus, CalendarPlus, X } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { useCallStore } from '../../store/callStore.js';
import { callService } from '../../services/call.service.js';
import { mediaService } from '../../services/media.service.js';
import { realtime } from '../../services/realtime.js';
import Avatar from '../ui/Avatar.jsx';

export default function ChatHeader({ conversation, onBack, searchOpen, onToggleSearch }) {
  const me = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);
  const activeCall = useCallStore((s) => s.activeCall);
  const [guestInviteOpen, setGuestInviteOpen] = useState(false);
  const [guestEmail, setGuestEmail] = useState('');
  const [guestInviteBusy, setGuestInviteBusy] = useState(false);
  const [shareMeetingBusy, setShareMeetingBusy] = useState(false);
  if (!conversation) return null;

  const other = (conversation.members || []).find((m) => m.id !== me?.id);
  const name = conversation.name || other?.displayName || other?.name || 'Unknown';

  const startCall = async (callType) => {
    if (activeCall) {
      toast('You are already in a call', 'error');
      return;
    }
    try {
      const res = await callService.invite(conversation.id, callType);
      // The backend wraps the call DTO as { success, data: { id, ... } }.
      const call = res?.data || res;
      await mediaService.joinCall(call.id, { withVideo: callType === 'video' });
      useCallStore.getState().startCall({
        callId: call.id,
        type: callType === 'video' ? 'video' : 'audio',
        direction: 'outgoing',
        peerId: other?.id,
        peerName: name,
        joined: true,
      });
      if (!conversation.isGroup) {
        if (call?.peerOnline || other?.online) {
          toast(`Ringing ${name}…`, 'info');
        } else {
          toast(`${name} is offline — sent ring & call invite`, 'info');
        }
      }
    } catch (e) {
      toast(e.message || 'Could not start the call', 'error');
    }
  };

  const inviteGuest = async (event) => {
    event.preventDefault();
    const email = guestEmail.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast('Enter a valid email address', 'error');
      return;
    }
    if (activeCall) {
      toast('You are already in a call', 'error');
      return;
    }

    setGuestInviteBusy(true);
    try {
      const meeting = await callService.createMeeting(
        `Call with ${name}`,
        new Date().toISOString(),
        conversation.id
      );
      const invite = meeting?.data || meeting;
      await callService.inviteMeetingEmail(invite.id, email);

      const joinToken = invite.joinUrl?.split('/').pop();
      await mediaService.joinMeetingRoom(`meeting-${invite.id}`, { joinToken });
      useCallStore.getState().startCall({
        callId: invite.id,
        type: 'meeting',
        direction: 'outgoing',
        peerId: invite.id,
        peerName: `Call with ${name}`
      });
      setGuestEmail('');
      setGuestInviteOpen(false);
      toast(`Call link sent to ${email}`, 'success');
    } catch (e) {
      toast(e.message || 'Could not start the guest call', 'error');
    } finally {
      setGuestInviteBusy(false);
    }
  };

  const shareMeetingInChat = async () => {
    setShareMeetingBusy(true);
    try {
      const created = await callService.createMeeting(
        `${name} — Quick Meeting`,
        new Date().toISOString(),
        conversation.id,
        true
      );
      const m = created?.data || created;
      if (m?.joinUrl) {
        const link = `${window.location.origin}${m.joinUrl}`;
        await realtime.sendMessage(
          conversation.id,
          `Join our Vybe meeting "${m.title}": ${link}`,
          {}
        );
        toast('Meeting link shared in chat', 'success');
      }
    } catch (e) {
      toast(e.message || 'Could not create meeting', 'error');
    } finally {
      setShareMeetingBusy(false);
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-6">
      <div className="flex min-w-0 items-center gap-3">
        {onBack && (
          <button
            onClick={onBack}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:hidden"
            title="Back to conversations"
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <div className="relative">
          <Avatar
            name={name}
            src={conversation.isGroup ? undefined : other?.avatarUrl}
            size={40}
            online={conversation.isGroup ? undefined : other?.online}
          />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-foreground">{name}</h2>
            {!conversation.isGroup && (
              <span className="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[9px] tracking-wider text-muted-foreground uppercase">
                E2E Key
              </span>
            )}
          </div>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <span className={`h-1.5 w-1.5 rounded-full ${conversation.isGroup ? 'bg-zinc-500' : other?.online ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
            {conversation.isGroup
              ? `${(conversation.members || []).length} members`
              : other?.online
                ? 'Active now'
                : 'Offline'}
            {' • '}End-to-end encrypted
          </p>
        </div>
      </div>

      {/* Quick Action Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={onToggleSearch}
          className={`rounded-md p-2 transition-all hover:bg-accent hover:text-foreground ${searchOpen ? 'bg-accent text-foreground' : 'text-muted-foreground'}`}
          title="Search in conversation"
        >
          <Search size={18} />
        </button>
        {!conversation.isGroup && (
          <>
            <button
              onClick={() => startCall('video')}
              className="rounded-md p-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
              title="Start Video Call"
            >
              <Video size={18} />
            </button>
            <button
              onClick={() => startCall('audio')}
              className="rounded-md p-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
              title="Start Audio Call"
            >
              <Phone size={18} />
            </button>
          </>
        )}
        <button
          onClick={shareMeetingInChat}
          disabled={shareMeetingBusy}
          className="rounded-md p-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground disabled:opacity-50"
          title="Create & share meeting in chat"
        >
          <CalendarPlus size={18} />
        </button>
        <button
          onClick={() => setGuestInviteOpen(true)}
          className="rounded-md p-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
          title="Invite someone by email"
        >
          <UserPlus size={18} />
        </button>
        <div className="mx-1 h-4 w-px bg-border" />
        <button
          onClick={() => useUiStore.getState().setContextPanelOpen(true)}
          className="rounded-md p-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
          title="View Details"
        >
          <Info size={18} />
        </button>
      </div>

      {guestInviteOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={inviteGuest}
            className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-foreground">Invite someone to a call</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  They can open the link, create an account, and join immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuestInviteOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
            <input
              type="email"
              required
              autoFocus
              value={guestEmail}
              onChange={(event) => setGuestEmail(event.target.value)}
              placeholder="guest@example.com"
              className="h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring"
            />
            <button
              type="submit"
              disabled={guestInviteBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <UserPlus size={15} />
              {guestInviteBusy ? 'Starting call…' : 'Start and send invite'}
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
