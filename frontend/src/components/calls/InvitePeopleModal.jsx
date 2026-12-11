import { useState } from 'react';
import { X, Copy, Check, RefreshCw, Mail, Link2, AlertCircle } from 'lucide-react';
import { callService } from '../../services/call.service.js';
import { useUiStore } from '../../store/uiStore.js';

export default function InvitePeopleModal({
  open,
  onClose,
  meetingId,
  meetingTitle,
  joinUrl,
  isHost,
  onJoinUrlUpdated,
}) {
  const toast = useUiStore((s) => s.toast);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [emailsInput, setEmailsInput] = useState('');
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState([]);

  if (!open) return null;

  const fullLink = joinUrl
    ? joinUrl.startsWith('http')
      ? joinUrl
      : `${window.location.origin}${joinUrl.startsWith('/') ? '' : '/'}${joinUrl}`
    : '';

  const copyLink = async () => {
    if (!fullLink) return;
    try {
      await navigator.clipboard.writeText(fullLink);
      setCopied(true);
      toast('Meeting link copied', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Could not copy link', 'error');
    }
  };

  const regenerateLink = async () => {
    if (!meetingId || !isHost || regenerating) return;
    setRegenerating(true);
    try {
      const updated = await callService.regenerateMeetingLink(meetingId);
      if (updated?.joinUrl) {
        onJoinUrlUpdated?.(updated.joinUrl);
        toast('New meeting link generated — previous link revoked', 'success');
      }
    } catch (e) {
      toast(e?.message || 'Could not regenerate link', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const sendInvites = async (e) => {
    e.preventDefault();
    if (!meetingId || sending) return;
    const parsed = emailsInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (parsed.length === 0) {
      toast('Enter at least one email address', 'error');
      return;
    }
    const invalid = parsed.filter((em) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em));
    if (invalid.length > 0) {
      toast(`Invalid email: ${invalid[0]}`, 'error');
      return;
    }
    setSending(true);
    try {
      const data = await callService.inviteMeetingEmail(meetingId, parsed);
      const list = Array.isArray(data?.results)
        ? data.results
        : parsed.map((email) => ({ email, sent: !!data?.sent }));
      setResults(list);
      const deliveredCount = list.filter((r) => r.delivered || r.sent).length;
      const sentCount = list.filter((r) => r.sent).length;
      if (deliveredCount === list.length) {
        if (sentCount === list.length) {
          toast(`Invitation sent to ${sentCount} recipient${sentCount > 1 ? 's' : ''}`, 'success');
        } else {
          toast(`Invitation delivered to ${deliveredCount} recipient${deliveredCount > 1 ? 's' : ''} (${sentCount} via email, ${deliveredCount - sentCount} via in-app)`, 'success');
        }
        setEmailsInput('');
      } else if (deliveredCount > 0) {
        toast(`Delivered ${deliveredCount} of ${list.length} invitations`, 'info');
      } else {
        toast('Could not deliver invitations. Email service may be unavailable.', 'error');
      }
    } catch (err) {
      toast(err?.message || 'Could not send invitations', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label="Invite People to Meeting"
        className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-semibold">Invite People</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Share the meeting link or send email invitations for {meetingTitle || 'this meeting'}.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Shareable Link */}
        {fullLink ? (
          <div className="mb-5 space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Link2 size={13} className="text-primary" />
              <span>Meeting Link</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={fullLink}
                onClick={(e) => e.target.select()}
                className="flex-1 rounded-lg border border-border bg-input px-3 py-2 font-mono text-xs text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            {isHost && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-muted-foreground">
                  Regenerating immediately invalidates the old link.
                </span>
                <button
                  type="button"
                  onClick={regenerateLink}
                  disabled={regenerating}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
                >
                  <RefreshCw size={11} className={regenerating ? 'animate-spin' : ''} />
                  <span>{regenerating ? 'Regenerating…' : 'Regenerate link'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mb-5 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            Direct 1:1 calls do not have a shareable meeting link.
          </div>
        )}

        {/* Email Invitations */}
        {meetingId && (
          <form onSubmit={sendInvites} className="space-y-3 border-t border-border pt-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Mail size={13} className="text-primary" />
              <span>Invite by Email</span>
            </label>
            <textarea
              rows={2}
              value={emailsInput}
              onChange={(e) => setEmailsInput(e.target.value)}
              placeholder="Enter one or more emails separated by commas or spaces…"
              className="w-full resize-none rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || !emailsInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Mail size={13} />
                <span>{sending ? 'Sending…' : 'Send Invitations'}</span>
              </button>
            </div>
          </form>
        )}

        {results.length > 0 && (
          <div className="mt-4 space-y-1.5 border-t border-border pt-3">
            <p className="text-[11px] font-medium text-muted-foreground">Delivery status</p>
            <div className="max-h-32 space-y-1 overflow-y-auto">
              {results.map((r) => (
                <div
                  key={r.email}
                  className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-xs"
                >
                  <span className="truncate">{r.email}</span>
                  <div className="flex items-center gap-1.5">
                    {r.sent && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500" title="Email sent">
                        <Check size={12} /> Email
                      </span>
                    )}
                    {r.inAppDelivered && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-500" title="In-app notification delivered">
                        <Check size={12} /> In-app
                      </span>
                    )}
                    {!r.sent && !r.inAppDelivered && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-500" title="Not delivered">
                        <AlertCircle size={12} /> Failed
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
