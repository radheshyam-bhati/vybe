import { useEffect, useState } from 'react';
import { PhoneOff, Phone, Video } from 'lucide-react';
import { useCallStore } from '../../store/callStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { mediaService } from '../../services/media.service.js';
import { callService } from '../../services/call.service.js';
import { apiPost } from '../../services/api.js';
import Avatar from '../ui/Avatar.jsx';

/**
 * Full-screen ringing overlay for an incoming call.
 * Accept → join the media room; decline → notify the caller via call.leave.
 */
export default function IncomingCallModal() {
  const incoming = useCallStore((s) => s.incoming);
  const clearIncoming = useCallStore((s) => s.clearIncoming);
  const startCall = useCallStore((s) => s.startCall);
  const setConnected = useCallStore((s) => s.setConnected);
  const toast = useUiStore((s) => s.toast);
  const [busy, setBusy] = useState(false);

  // Ring tone via WebAudio + native desktop Dock/Notification alert
  useEffect(() => {
    if (!incoming) return;
    if (typeof window !== 'undefined' && window.vybeDesktop?.notifyIncomingCall) {
      window.vybeDesktop.notifyIncomingCall({
        fromName: incoming.fromName,
        callType: incoming.callType || (incoming.withVideo ? 'video' : 'audio'),
      });
    }
    let ctx;
    let interval;
    try {
      ctx = new AudioContext();
      interval = setInterval(() => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 440;
        o.type = 'sine';
        g.gain.value = 0.05;
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.6);
      }, 900);
    } catch {}
    return () => {
      clearInterval(interval);
      ctx?.close().catch(() => {});
    };
  }, [incoming]);

  if (!incoming) return null;

  const accept = async () => {
    setBusy(true);
    try {
      const callId = incoming.callId;
      // Mark ourselves as joined on the call session, then enter the media room.
      await callService.join(callId).catch(() => {});
      await mediaService.joinCall(callId, { withVideo: incoming.withVideo });
      const peerName = incoming.fromName || 'Contact';
      startCall({
        callId,
        type: incoming.callType === 'video' || incoming.withVideo ? 'video' : 'audio',
        direction: 'incoming',
        peerId: incoming.fromUserId,
        peerName,
        joined: true,
      });
      setConnected(true);
    } catch (e) {
      toast(e.message || 'Could not join the call', 'error');
      clearIncoming();
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    clearIncoming();
    try {
      if (incoming.callId) {
        await apiPost(`/api/calls/${incoming.callId}/leave`, {});
      }
    } catch {}
  };

  const isVideo = incoming.callType === 'video' || incoming.withVideo;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 backdrop-blur-sm">
      <div className="animate-fade-in flex w-[min(92vw,420px)] flex-col items-center gap-6 rounded-xl border border-border bg-card/95 p-10 text-center shadow-2xl">
        <div className="relative">
          <div className="animate-ring absolute inset-0 rounded-full border-2 border-primary/40" />
          <Avatar name={incoming.fromName} size={96} />
        </div>
        <div>
          <p className="text-xl font-semibold text-foreground">{incoming.fromName}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Incoming {isVideo ? 'video' : 'voice'} call…
          </p>
        </div>
        <div className="flex items-center gap-6">
          <button
            onClick={decline}
            disabled={busy}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-lg transition-all hover:opacity-90 active:scale-95 disabled:opacity-50"
            title="Decline"
          >
            <PhoneOff size={26} />
          </button>
          <button
            onClick={accept}
            disabled={busy}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition-all hover:bg-emerald-500 active:scale-95 disabled:opacity-50"
            title="Accept"
          >
            {isVideo ? <Video size={26} /> : <Phone size={26} />}
          </button>
        </div>
      </div>
    </div>
  );
}
