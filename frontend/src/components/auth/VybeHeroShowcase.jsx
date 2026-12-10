import { useEffect, useRef, useState } from 'react';
import {
  Zap,
  ShieldCheck,
  Video,
  Mic,
  MicOff,
  PhoneOff,
  CheckCheck,
  Lock,
  MessageSquare,
  Sparkles,
} from 'lucide-react';

const TAGLINES = [
  'Connect Without Limits.',
  'Conversations That Flow.',
  'Bring Everyone Together.',
];

const CHAT_DEMO_MESSAGES = [
  'Ready for the 4K design review?',
  'Screen share & E2E keys active.',
  'Audio latency looks great at 18ms.',
];

/** Clean abstract vector avatar in pure slate/blue/emerald tones. */
function AbstractAvatar({ variant = 'blue', size = 'md' }) {
  const palette =
    variant === 'emerald'
      ? { bg: 'bg-emerald-600', ring: 'ring-emerald-400/35' }
      : variant === 'slate'
      ? { bg: 'bg-slate-600', ring: 'ring-slate-400/30' }
      : { bg: 'bg-blue-600', ring: 'ring-blue-400/35' };

  const dim = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';

  return (
    <div
      className={`relative flex ${dim} shrink-0 items-center justify-center rounded-full ${palette.bg} ring-2 ${palette.ring} shadow-sm`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white/95" fill="none">
        <circle cx="12" cy="8.5" r="3.2" fill="currentColor" opacity="0.95" />
        <path
          d="M5.5 19c.6-3.1 3.3-5 6.5-5s5.9 1.9 6.5 5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

const WAVE_HEIGHTS = [0.42, 0.85, 0.58, 1, 0.72, 0.92, 0.48, 0.82, 0.52];

function formatClock(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function VybeHeroShowcase() {
  const [taglineIdx, setTaglineIdx] = useState(0);
  const [chatMsgIdx, setChatMsgIdx] = useState(0);
  const [chatTyping, setChatTyping] = useState(true);
  const [meetingSecs, setMeetingSecs] = useState(4 * 60 + 12);
  const chatTimers = useRef([]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setChatTyping(false);
      return undefined;
    }
    const t1 = setInterval(() => {
      setTaglineIdx((i) => (i + 1) % TAGLINES.length);
    }, 5200);

    // Chat demo loop: typing indicator → progressive message reveal → pause.
    // `advance` is false on the first pass so message[0] is revealed first.
    const loop = (advance) => {
      if (advance) setChatMsgIdx((i) => (i + 1) % CHAT_DEMO_MESSAGES.length);
      setChatTyping(true);
      chatTimers.current.push(
        setTimeout(() => {
          setChatTyping(false);
          chatTimers.current.push(setTimeout(() => loop(true), 3400));
        }, 1100)
      );
    };
    loop(false);

    return () => {
      clearInterval(t1);
      chatTimers.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    const t = setInterval(() => setMeetingSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="space-y-4">
      {/* Hero Copy — crisp solid foreground, zero pink/violet gradients */}
      <div className="space-y-2.5">
        <div className="animate-slide-up [animation-fill-mode:both] inline-flex items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-1 text-xs font-medium text-foreground shadow-sm backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span key={taglineIdx} className="animate-fade-in font-semibold text-foreground">
            {TAGLINES[taglineIdx]}
          </span>
        </div>

        <h1 className="animate-slide-up [animation-fill-mode:both] font-heading text-2xl font-extrabold leading-[1.12] tracking-tight text-foreground sm:text-3xl lg:text-[2.25rem] [animation-delay:90ms]">
          Every Connection.{' '}
          <span className="text-primary">One Beautiful Space.</span>
        </h1>

        <p className="animate-slide-up [animation-fill-mode:both] max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm [animation-delay:180ms]">
          Chat, call, and collaborate with the people who matter. Experience seamless
          communication in one secure workspace.
        </p>
      </div>

      {/* Animated Product Workflow Showcase (Desktop & Tablet) */}
      <div
        className="vybe-enter relative hidden h-[305px] w-full overflow-hidden rounded-3xl border border-border bg-gradient-to-b from-card/95 to-secondary/90 p-4 shadow-2xl shadow-black/20 backdrop-blur-xl sm:block"
        aria-label="Interactive workflow preview of Vybe messaging, 4K video calling, and encrypted audio"
      >
        {/* Top glass highlight */}
        <div className="pointer-events-none absolute top-0 right-10 left-10 h-px bg-gradient-to-r from-transparent via-blue-400/50 to-transparent" />

        {/* Layered depth lighting (pure blue/sky) */}
        <div className="pointer-events-none absolute top-1/2 left-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -top-20 -left-16 h-52 w-52 rounded-full bg-blue-500/12 blur-3xl vybe-orb-drift" />
        <div className="pointer-events-none absolute -right-16 -bottom-20 h-52 w-52 rounded-full bg-violet-500/12 blur-3xl vybe-orb-drift" />

        {/* Subtle structural dot grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06] dark:opacity-[0.1]"
          style={{
            backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
          aria-hidden="true"
        />

        {/* Animated SVG Workflow Connectors + Moving Light Particles */}
        <svg
          viewBox="0 0 540 280"
          className="pointer-events-none absolute inset-0 h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="vybeFlowBlue" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.35" />
            </linearGradient>
            <filter id="vybeParticleGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Soft underlay strokes give the connectors a luminous trail */}
          <path d="M270 140 C 205 125, 175 82, 128 66" stroke="#3B82F6" strokeOpacity="0.12" strokeWidth="7" strokeLinecap="round" />
          <path d="M270 140 C 335 120, 365 82, 412 66" stroke="#8B5CF6" strokeOpacity="0.12" strokeWidth="7" strokeLinecap="round" />
          <path d="M270 140 C 205 170, 175 205, 130 222" stroke="#22C58B" strokeOpacity="0.1" strokeWidth="7" strokeLinecap="round" />
          <path d="M270 140 C 335 170, 365 205, 412 222" stroke="#38BDF8" strokeOpacity="0.1" strokeWidth="7" strokeLinecap="round" />

          {/* Paths radiating from central hub (270, 140) to the 4 workflow nodes */}
          <path
            id="vybePathTL"
            d="M270 140 C 205 125, 175 82, 128 66"
            stroke="url(#vybeFlowBlue)"
            strokeWidth="2"
            strokeLinecap="round"
            className="vybe-dash-flow"
          />
          <path
            id="vybePathTR"
            d="M270 140 C 335 120, 365 82, 412 66"
            stroke="url(#vybeFlowBlue)"
            strokeWidth="2"
            strokeLinecap="round"
            className="vybe-dash-flow"
          />
          <path
            id="vybePathBL"
            d="M270 140 C 205 170, 175 205, 130 222"
            stroke="url(#vybeFlowBlue)"
            strokeWidth="2"
            strokeLinecap="round"
            className="vybe-dash-flow"
          />
          <path
            id="vybePathBR"
            d="M270 140 C 335 170, 365 205, 412 222"
            stroke="url(#vybeFlowBlue)"
            strokeWidth="2"
            strokeLinecap="round"
            className="vybe-dash-flow"
          />

          {/* Moving light particles traveling along each connection line */}
          <circle r="3.4" fill="#60A5FA" filter="url(#vybeParticleGlow)" className="vybe-particle">
            <animateMotion dur="2.4s" repeatCount="indefinite">
              <mpath href="#vybePathTL" />
            </animateMotion>
          </circle>
          <circle r="3.4" fill="#A78BFA" filter="url(#vybeParticleGlow)" className="vybe-particle">
            <animateMotion dur="2.9s" begin="0.7s" repeatCount="indefinite">
              <mpath href="#vybePathTR" />
            </animateMotion>
          </circle>
          <circle r="3.4" fill="#34D399" filter="url(#vybeParticleGlow)" className="vybe-particle">
            <animateMotion dur="2.7s" begin="1.2s" repeatCount="indefinite">
              <mpath href="#vybePathBL" />
            </animateMotion>
          </circle>
          <circle r="3.4" fill="#38BDF8" filter="url(#vybeParticleGlow)" className="vybe-particle">
            <animateMotion dur="3.1s" begin="0.3s" repeatCount="indefinite">
              <mpath href="#vybePathBR" />
            </animateMotion>
          </circle>

          {/* Return-flow particles travelling back toward the core */}
          <circle r="2.4" fill="#93C5FD" filter="url(#vybeParticleGlow)" opacity="0.8" className="vybe-particle">
            <animateMotion dur="3.4s" begin="0.5s" repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" calcMode="linear">
              <mpath href="#vybePathTL" />
            </animateMotion>
          </circle>
          <circle r="2.4" fill="#C4B5FD" filter="url(#vybeParticleGlow)" opacity="0.8" className="vybe-particle">
            <animateMotion dur="3.8s" begin="1.6s" repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" calcMode="linear">
              <mpath href="#vybePathBR" />
            </animateMotion>
          </circle>

          {/* Endpoint anchor nodes */}
          <circle cx="128" cy="66" r="3.5" fill="#3B82F6" />
          <circle cx="412" cy="66" r="3.5" fill="#8B5CF6" />
          <circle cx="130" cy="222" r="3.5" fill="#22C58B" />
          <circle cx="412" cy="222" r="3.5" fill="#22C58B" />
        </svg>

        {/* Central Hub & 4 Workflow Nodes */}
        <div className="relative z-10 flex h-[272px] items-center justify-center">
          {/* Central VYBE Core Hub with breathing float, glowing halo, rotating orbital rings & sonar pulse */}
          <div className="vybe-core-breathe relative flex flex-col items-center justify-center">
            {/* Breathing blue-violet halo behind the core */}
            <div className="vybe-core-halo absolute h-24 w-24 rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.4),rgba(139,92,246,0.22)_55%,transparent_72%)] blur-md" />
            {/* Expanding sonar ring */}
            <div className="vybe-sonar absolute h-16 w-16 rounded-full border border-blue-400/50" />
            {/* Outer rotating dashed orbital ring */}
            <div className="vybe-orbit-slow absolute h-28 w-28 rounded-full border border-dashed border-blue-400/40" />
            {/* Inner counter-rotating ring */}
            <div className="vybe-orbit-reverse absolute h-20 w-20 rounded-full border border-blue-500/40 border-t-blue-400" />
            {/* Third orbit carrying traveling nodes */}
            <div className="vybe-dot-orbit absolute h-36 w-36" aria-hidden="true">
              <span className="absolute top-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-400 shadow-[0_0_6px_2px_rgba(96,165,250,0.8)]" />
              <span className="absolute right-0 bottom-0 h-1.5 w-1.5 translate-x-1/2 translate-y-1/2 rounded-full bg-violet-400 shadow-[0_0_6px_2px_rgba(167,139,250,0.8)]" />
              <span className="absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-sky-400 shadow-[0_0_6px_2px_rgba(56,189,248,0.8)]" />
            </div>
            {/* Core Icon */}
            <div className="relative flex h-13 w-13 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-xl shadow-blue-600/40 ring-4 ring-blue-500/25">
              <Zap size={22} strokeWidth={2.5} />
            </div>
            <span className="mt-2 rounded-full border border-border bg-background/95 px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-muted-foreground uppercase shadow-sm">
              Vybe Core
            </span>
          </div>

          {/* Step 1 (Top-Left): Floating Incoming Chat Card with progressive message reveal */}
          <div className="vybe-enter vybe-float-slow absolute top-1 left-1 z-20 w-56 rounded-2xl border border-border bg-background/95 p-3 shadow-lg backdrop-blur-md">
            <div className="mb-1 flex items-center justify-between text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
              <span className="inline-flex items-center gap-1 text-blue-500">
                <MessageSquare size={10} /> 01 · Instant Chat
              </span>
              <span>Now</span>
            </div>
            <div className="flex items-start gap-2.5">
              <div className="relative">
                <AbstractAvatar variant="blue" size="sm" />
                <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-emerald-500" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-foreground">Khushi</p>
                {chatTyping ? (
                  <span className="mt-1 flex items-center gap-1" aria-hidden="true">
                    <span className="vybe-typing-dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                    <span className="vybe-typing-dot h-1.5 w-1.5 rounded-full bg-muted-foreground [animation-delay:150ms]" />
                    <span className="vybe-typing-dot h-1.5 w-1.5 rounded-full bg-muted-foreground [animation-delay:300ms]" />
                  </span>
                ) : (
                  <p
                    key={chatMsgIdx}
                    className="animate-fade-in mt-0.5 text-[10.5px] leading-snug text-muted-foreground"
                  >
                    {CHAT_DEMO_MESSAGES[chatMsgIdx]}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Step 2 (Top-Right): Live 4K Video Meeting Tile with Active Speaker */}
          <div className="vybe-enter vybe-float-alt absolute top-1 right-1 z-20 w-60 rounded-2xl border border-border bg-background/95 p-3 shadow-lg backdrop-blur-md [animation-delay:120ms]">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                02 · Live Meeting
              </span>
              <span className="rounded-md bg-blue-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-blue-500">
                4K · {formatClock(meetingSecs)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {/* Active Speaker Tile */}
              <div className="vybe-speaker-pulse relative flex h-13 flex-col items-center justify-center rounded-xl border-2 border-emerald-500/70 bg-secondary/85">
                <AbstractAvatar variant="emerald" size="sm" />
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="text-[9px] font-semibold text-foreground">Ankit</span>
                  {/* Active speaker animated micro-bars */}
                  <span className="flex h-2.5 items-end gap-0.5" aria-hidden="true">
                    <span className="vybe-wave-bar h-2 w-0.5 rounded-full bg-emerald-500" />
                    <span className="vybe-wave-bar h-2.5 w-0.5 rounded-full bg-emerald-500 [animation-delay:160ms]" />
                    <span className="vybe-wave-bar h-1.5 w-0.5 rounded-full bg-emerald-500 [animation-delay:320ms]" />
                  </span>
                </div>
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              </div>
              <div className="relative flex h-13 flex-col items-center justify-center rounded-xl border border-border bg-secondary/80">
                <AbstractAvatar variant="slate" size="sm" />
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="text-[9px] font-medium text-foreground">Radheshyam</span>
                  <MicOff size={8} className="text-muted-foreground" aria-hidden="true" />
                </div>
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-foreground">
                <Mic size={10} />
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-foreground">
                <Video size={10} />
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white">
                <PhoneOff size={10} />
              </span>
            </div>
          </div>

          {/* Step 3 (Bottom-Left): Outgoing Reply + Continuous Audio Waveform */}
          <div className="vybe-enter vybe-float-alt absolute bottom-1 left-1 z-20 w-56 rounded-2xl border border-border bg-background/95 p-3 shadow-lg backdrop-blur-md [animation-delay:220ms]">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-600 px-2.5 py-1.5 text-white">
              <span className="text-[11px] font-medium">Joining the room now!</span>
              <CheckCheck size={13} className="shrink-0 opacity-90" />
            </div>
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span className="relative flex h-5 w-5 items-center justify-center" aria-hidden="true">
                  <span className="vybe-voice-ring absolute inset-0 rounded-full bg-blue-500/30" />
                  <Mic size={11} className="relative text-blue-500" />
                </span>
                <span className="flex gap-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500/70 animate-pulse [animation-delay:200ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500/40 animate-pulse [animation-delay:400ms]" />
                </span>
                <span>Voice active</span>
              </div>
              <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
                {WAVE_HEIGHTS.map((h, idx) => (
                  <span
                    key={idx}
                    style={{
                      height: `${Math.round(h * 15)}px`,
                      animationDelay: `${idx * 95}ms`,
                    }}
                    className="vybe-wave-bar w-0.5 rounded-full bg-blue-500"
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Step 4 (Bottom-Right): Security & Passkey Indicator */}
          <div className="vybe-enter vybe-float-slow absolute right-1 bottom-1 z-20 w-54 rounded-2xl border border-border bg-background/95 p-3 shadow-lg backdrop-blur-md [animation-delay:320ms]">
            <div className="flex items-center gap-2.5">
              <div className="vybe-shield-glow vybe-shield-sweep flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <ShieldCheck size={18} />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
                  <Lock size={10} className="text-emerald-500" />
                  E2E Encrypted
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  Passkey &amp; OAuth protected
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Mobile Hero Pill */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/85 px-4 py-3 backdrop-blur-md sm:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Sparkles size={15} />
          </div>
          <div>
            <p className="text-xs font-semibold text-foreground">E2E Encrypted Workspace</p>
            <p className="text-[10px] text-muted-foreground">Chat, 4K Video &amp; Meetings</p>
          </div>
        </div>
        <ShieldCheck size={18} className="text-emerald-500 shrink-0" />
      </div>
    </div>
  );
}
