import { useEffect, useState } from 'react';
import { Check, CheckCheck, FileText, Download, Pencil, ExternalLink, Video } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Avatar from '../ui/Avatar.jsx';
import { cryptoService } from '../../services/crypto.service.js';
import { attachmentService } from '../../services/attachment.service.js';
import { messageService } from '../../services/message.service.js';

const timeFmt = (ts) =>
  new Date(Number(ts)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Renders an E2EE file attachment: decrypts on demand, shows image preview
 *  inline for images, download card otherwise. */
function FileAttachment({ message, conversationId, peerUserId }) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const isImage = (message.mimeType || '').startsWith('image/');

  const resolve = async () => {
    if (url || loading) return;
    setLoading(true);
    try {
      const u = await cryptoService.getDecryptedFileUrl(
        conversationId,
        peerUserId,
        message.fileId,
        message.fileName,
        message.mimeType,
        message.wrappedKey,
        message.fileIv
      );
      setUrl(u);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isImage) resolve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.fileId]);

  if (isImage && url) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block">
        <img src={url} alt={message.fileName || 'image'} className="max-h-64 max-w-full rounded-lg object-cover" />
      </a>
    );
  }

  return (
    <button
      onClick={resolve}
      disabled={loading}
      className="flex items-center gap-3 rounded-lg border border-border/60 bg-background/60 px-3 py-2.5 text-left transition-colors hover:bg-background"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent">
        <FileText size={16} className="text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{message.fileName || 'Attachment'}</span>
        <span className="block text-[10px] text-muted-foreground">
          {fmtSize(message.fileSize)} {loading ? '· decrypting…' : ''}
        </span>
      </span>
      <Download size={14} className="shrink-0 text-muted-foreground" />
    </button>
  );
}

const previewCache = new Map();

function firstUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s]+/);
  return m ? m[0].replace(/[),.;!?"]+$/, '') : null;
}

/** Fetches and renders a link-preview card for the first URL in a message. */
function LinkPreviewCard({ url, isOwn }) {
  const [preview, setPreview] = useState(previewCache.get(url) || null);

  useEffect(() => {
    if (!url || previewCache.has(url)) {
      setPreview(previewCache.get(url) || null);
      return;
    }
    let alive = true;
    messageService
      .linkPreview(url)
      .then((p) => {
        if (!p || p.error || (!p.title && !p.description && !p.image)) return;
        previewCache.set(url, p);
        if (alive) setPreview(p);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [url]);

  if (!preview) return null;

  return (
    <a
      href={preview.url || url}
      target="_blank"
      rel="noreferrer"
      className={`mt-1.5 flex max-w-64 items-stretch overflow-hidden rounded-lg border text-left transition-opacity hover:opacity-90 ${
        isOwn ? 'border-primary-foreground/25 bg-primary-foreground/10' : 'border-border bg-background'
      }`}
    >
      {preview.image ? (
        <img src={preview.image} alt="" className="h-16 w-16 shrink-0 object-cover" loading="lazy" />
      ) : preview.favicon ? (
        <span className="flex h-16 w-12 shrink-0 items-center justify-center bg-accent">
          <img src={preview.favicon} alt="" className="h-5 w-5" loading="lazy" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 p-2">
        <span className={`flex items-center gap-1 text-[9px] font-bold tracking-wider uppercase ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
          {preview.siteName || 'Link'}
          <ExternalLink size={8} />
        </span>
        {preview.title && (
          <span className={`mt-0.5 line-clamp-2 block text-[11px] font-semibold ${isOwn ? 'text-primary-foreground' : 'text-foreground'}`}>
            {preview.title}
          </span>
        )}
        {preview.description && (
          <span className={`mt-0.5 line-clamp-2 block text-[10px] ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
            {preview.description}
          </span>
        )}
      </span>
    </a>
  );
}

function MeetingInviteCard({ content, isOwn }) {
  const navigate = useNavigate();
  if (!content) return null;
  const match = String(content).match(/(?:https?:\/\/[^\s]+)?(\/meeting\/([A-Za-z0-9_-]+))/);
  if (!match) return null;
  const joinPath = match[1];

  return (
    <div
      className={`mt-2 flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
        isOwn
          ? 'border-primary-foreground/25 bg-primary-foreground/10 text-primary-foreground'
          : 'border-border bg-card text-foreground'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            isOwn ? 'bg-primary-foreground/20' : 'bg-primary/15 text-primary'
          }`}
        >
          <Video size={15} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold">Vybe Meeting Room</p>
          <p className={`truncate text-[10px] ${isOwn ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>
            Tap to join video & audio
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => navigate(joinPath)}
        className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-opacity hover:opacity-90 ${
          isOwn
            ? 'bg-primary-foreground text-primary'
            : 'bg-primary text-primary-foreground'
        }`}
      >
        Join
      </button>
    </div>
  );
}

export default function MessageBubble({
  message,
  isOwn,
  showAvatar,
  senderName,
  avatarUrl,
  conversationId,
  peerUserId,
  replyTo,
  onReplyClick
}) {
  if (message.type === 'system') {
    return (
      <div className="my-3 flex justify-center">
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs text-muted-foreground">
          {message.content}
        </span>
      </div>
    );
  }

  const failed = message.decryptionFailed;
  const reactions = Array.isArray(message.reactions) ? message.reactions : [];
  const grouped = reactions.reduce((acc, r) => {
    acc[r.emoji] = acc[r.emoji] || [];
    acc[r.emoji].push(r.userName || 'User');
    return acc;
  }, {});

  return (
    <div
      id={`msg-${message.id}`}
      className={`group flex max-w-[70%] items-start gap-3 ${isOwn ? 'ml-auto flex-row-reverse' : ''}`}
    >
      {showAvatar ? (
        <Avatar name={isOwn ? 'You' : senderName} src={avatarUrl} size={32} className="mt-0.5" />
      ) : (
        <div className="w-8 shrink-0" />
      )}
      <div className={`min-w-0 space-y-1 ${isOwn ? 'text-right' : ''}`}>
        <div className={`flex items-baseline gap-2 ${isOwn ? 'justify-end' : ''}`}>
          <span className="text-xs font-semibold text-foreground">
            {isOwn ? 'You' : senderName}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">
            {timeFmt(message.timestamp || message.createdAt)}
          </span>
        </div>

        {/* Reply quote */}
        {replyTo && (
          <button
            onClick={() => onReplyClick?.(replyTo.id)}
            className={`block w-full rounded-md border-l-2 border-primary/60 bg-background/50 px-2.5 py-1.5 text-left text-[11px] ${
              isOwn ? 'mr-0 ml-auto max-w-[90%]' : 'max-w-[90%]'
            }`}
          >
            <span className="block truncate font-semibold text-foreground">
              {replyTo.senderName || 'Message'}
            </span>
            <span className="block truncate text-muted-foreground">{replyTo.content || 'Attachment'}</span>
          </button>
        )}

        <div
          className={`animate-fade-in p-3 text-xs leading-relaxed break-words ${
            failed
              ? 'rounded-lg border border-destructive/30 bg-red-950/40 text-red-300'
              : isOwn
                ? 'rounded-l-lg rounded-br-lg bg-primary text-left text-primary-foreground'
                : 'rounded-r-lg rounded-bl-lg border border-border bg-accent text-foreground'
          }`}
        >
          {message.fileId ? (
            <FileAttachment
              message={message}
              conversationId={conversationId}
              peerUserId={peerUserId}
            />
          ) : (
            <>
              <MessageContent content={message.content} />
              <MeetingInviteCard content={message.content} isOwn={isOwn} />
              <LinkPreviewCard url={firstUrl(message.content)} isOwn={isOwn} />
            </>
          )}
        </div>

        {/* Reactions */}
        {Object.keys(grouped).length > 0 && (
          <div className={`flex flex-wrap gap-1 ${isOwn ? 'justify-end' : ''}`}>
            {Object.entries(grouped).map(([emoji, users]) => (
              <span
                key={emoji}
                title={users.join(', ')}
                className="flex items-center gap-1 rounded-full border border-border bg-card px-1.5 py-0.5 text-[10px]"
              >
                {emoji}
                {users.length > 1 && <span className="text-muted-foreground">{users.length}</span>}
              </span>
            ))}
          </div>
        )}

        {isOwn && (
          <div className="flex items-center justify-end gap-1 pr-1 font-mono text-[10px] text-muted-foreground">
            {message.edited && <span className="flex items-center gap-0.5"><Pencil size={9} />edited</span>}
            <span>{message.status === 'read' ? 'Read' : message.status === 'delivered' ? 'Delivered' : 'Sent'}</span>
            {message.status === 'read' ? (
              <CheckCheck size={12} className="text-emerald-500" />
            ) : message.status === 'delivered' ? (
              <CheckCheck size={12} className="text-muted-foreground" />
            ) : (
              <Check size={12} className="text-muted-foreground" />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Renders message text with clickable links and a link-preview card when the
 *  backend preview has been fetched. */
function MessageContent({ content }) {
  if (!content) return null;
  const text = String(content);
  const urlMatch = text.match(/https?:\/\/[^\s]+/);
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noreferrer"
            className="break-all underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
          >
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </span>
  );
}
