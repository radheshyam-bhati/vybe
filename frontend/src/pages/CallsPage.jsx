import { useEffect, useState } from 'react';
import { useCallStore } from '../store/callStore.js';
import { useConversationStore } from '../store/conversationStore.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { callService } from '../services/call.service.js';
import { mediaService } from '../services/media.service.js';
import Button from '../components/ui/Button.jsx';
import Avatar from '../components/ui/Avatar.jsx';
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

  const createMeeting = async () => {
    if (!meetingTitle.trim()) {
      toast('Give the meeting a title', 'error');
      return;
    }
    const startTime = meetingTime ? new Date(meetingTime).toISOString() : new Date().toISOString();
    try {
      const meeting = await callService.createMeeting(meetingTitle.trim(), startTime, selectedConv || null);
      toast('Meeting created — share the link to invite people', 'success');
      setMeetingTitle('');
      setMeetingTime('');
      loadAll();
    } catch (e) {
      toast(e.message || 'Could not create the meeting', 'error');
    }
  };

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

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <h1 className="text-lg font-semibold text-white">Calls & meetings</h1>
        <div className="flex rounded-xl bg-white/5 p-1">
          {[
            { id: 'calls', label: 'Calls' },
            { id: 'meetings', label: 'Meetings' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === t.id ? 'bg-brand-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {tab === 'calls' ? (
          <>
            <div className="mb-6 rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
              <h2 className="mb-3 text-sm font-semibold text-zinc-300">Start a call</h2>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={selectedConv}
                  onChange={(e) => setSelectedConv(e.target.value)}
                  className="h-11 min-w-52 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
                >
                  <option value="">Choose a conversation…</option>
                  {conversations.map((c) => (
                    <option key={c.id} value={c.id} className="bg-zinc-900">
                      {convName(c)}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  disabled={startBusy || !selectedConv}
                  onClick={() => startCall('audio')}
                >
                  📞 Voice call
                </Button>
                <Button
                  disabled={startBusy || !selectedConv}
                  onClick={() => startCall('video')}
                >
                  🎥 Video call
                </Button>
              </div>
            </div>

            <h2 className="mb-3 text-sm font-semibold text-zinc-300">History</h2>
            {loading ? (
              <div className="flex justify-center py-10"><Spinner /></div>
            ) : history.length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">No calls yet. Start one above.</p>
            ) : (
              <div className="space-y-2">
                {history.map((c) => {
                  const conv = conversations.find((x) => x.id === c.conversationId);
                  return (
                    <div key={c.id} className="flex items-center gap-3 rounded-xl border border-white/5 bg-zinc-900/40 px-4 py-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600/20 text-lg">
                        {c.callType === 'video' ? '🎥' : '📞'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-100">{convName(conv)}</p>
                        <p className="text-xs text-zinc-500">
                          {c.callType === 'video' ? 'Video call' : 'Voice call'} · {fmtTime(c.startedAt)}
                          {c.durationSeconds ? ` · ${fmtDuration(c.durationSeconds)}` : ''}
                        </p>
                      </div>
                      {c.endedAt ? (
                        <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-400">Ended</span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-300">Active</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="mb-6 rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
              <h2 className="mb-3 text-sm font-semibold text-zinc-300">Schedule a meeting</h2>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="Meeting title"
                  className="h-11 min-w-52 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-brand-500/60 focus:outline-none"
                />
                <input
                  type="datetime-local"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  className="h-11 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none [color-scheme:dark]"
                />
                <Button onClick={createMeeting}>Create</Button>
              </div>
            </div>

            <h2 className="mb-3 text-sm font-semibold text-zinc-300">Your meetings</h2>
            {loading ? (
              <div className="flex justify-center py-10"><Spinner /></div>
            ) : meetings.length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">No meetings yet. Create one above.</p>
            ) : (
              <div className="space-y-2">
                {meetings.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 rounded-xl border border-white/5 bg-zinc-900/40 px-4 py-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-fuchsia-600/20 text-lg">📅</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">{m.title}</p>
                      <p className="text-xs text-zinc-500">{fmtTime(m.startTime)} · {m.status}</p>
                    </div>
                    <button
                      onClick={() => joinMeeting(m)}
                      disabled={m.status === 'ENDED' || m.status === 'CANCELLED'}
                      className="shrink-0 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-500 disabled:opacity-40"
                    >
                      {m.status === 'SCHEDULED' ? 'Start now' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
