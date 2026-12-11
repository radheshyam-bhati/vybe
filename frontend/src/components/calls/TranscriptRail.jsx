import { useState, useRef, useEffect, useCallback } from 'react';
import { X, ChevronDown, MessageSquare, Volume2, VolumeX, Copy } from 'lucide-react';
import { createPortal } from 'react-dom';

/**
 * Transcript Rail - Real-time captions display
 * Ported from Synthetix Engine - responsive, becomes bottom sheet on mobile
 */
export default function TranscriptRail({
  transcripts = [],
  isActive = false,
  sttActive = false,
  onToggle = () => {},
  onClear = () => {},
  onCopy = () => {},
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const railRef = useRef(null);
  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom on new transcripts
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileSheet(mobile && isExpanded);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, [isExpanded]);

  const totalChars = transcripts.reduce((sum, t) => sum + (t.text?.length || 0), 0);
  const wordCount = transcripts.reduce((sum, t) => sum + (t.text?.split(/\s+/).filter(Boolean).length || 0), 0);

  if (!isActive && transcripts.length === 0) return null;

  const renderContent = () => (
    <div
      ref={railRef}
      className={`transition-all duration-300 ${
        isMobileSheet
          ? 'fixed inset-x-0 bottom-0 z-50 max-h-[60vh] bg-white dark:bg-zinc-950 rounded-t-2xl border-t border-border shadow-2xl'
          : 'fixed right-4 bottom-4 z-40 w-80 max-h-96 bg-white dark:bg-zinc-950 rounded-2xl border border-border shadow-2xl'
      }`}
      role="region"
      aria-label="Live captions"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border p-3 px-4 sticky top-0 bg-white/95 dark:bg-zinc-950/95 backdrop-blur z-10 rounded-t-2xl">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-primary" />
          <span className="font-semibold text-sm">Live Captions</span>
          {sttActive && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500 text-[10px] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {!isMobileSheet && (
            <button
              onClick={onCopy}
              className="p-1.5 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              title="Copy all transcripts"
            >
              <Copy className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={onClear}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            title="Clear transcripts"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            title={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Transcripts List */}
      <div className={`flex-1 overflow-y-auto p-3 ${isExpanded ? '' : 'max-h-32'}`}>
        <div className="space-y-2">
          {transcripts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground py-8">
              <MessageSquare className="h-8 w-8 opacity-30" />
              <p className="mt-2 text-sm">No captions yet</p>
              <p className="text-xs">Speak to generate captions</p>
            </div>
          ) : (
            transcripts.map((t, idx) => (
              <div
                key={t.id || idx}
                className="flex gap-2 text-sm animate-fade-in"
                data-speaker={t.speakerId || t.speaker}
              >
                <div className="flex-shrink-0 w-5 text-center text-[10px] text-muted-foreground font-mono">
                  {t.timestamp ? new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-xs text-primary">
                      {t.speakerName || t.speakerId || t.speaker || 'Unknown'}
                    </span>
                    {t.speaker === 'local' && (
                      <span className="px-1 py-0.5 rounded text-[9px] font-medium bg-primary/20 text-primary">You</span>
                    )}
                  </div>
                  <p className="text-foreground whitespace-pre-wrap break-words">{t.text}</p>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Stats Footer */}
      {transcripts.length > 0 && isExpanded && (
        <div className="border-t border-border p-2 px-4 text-[10px] text-muted-foreground flex items-center justify-between">
          <span>{transcripts.length} entries · {wordCount} words · {totalChars} chars</span>
          <span className="font-mono">{transcripts[transcripts.length - 1]?.timestamp ? new Date(transcripts[transcripts.length - 1].timestamp).toLocaleTimeString() : ''}</span>
        </div>
      )}
    </div>
  );

  if (isMobileSheet) {
    return createPortal(renderContent(), document.body);
  }

  return renderContent();
}