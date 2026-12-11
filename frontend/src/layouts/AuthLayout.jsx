import { Link, Outlet, useLocation } from 'react-router-dom';
import { Zap, Sun, Moon, ArrowRight } from 'lucide-react';
import { useThemeStore } from '../store/themeStore.js';
import VybeHeroShowcase from '../components/auth/VybeHeroShowcase.jsx';

/**
 * Split-screen animated auth shell:
 * - Atmospheric layered background (dark & light)
 * - Clean minimalist header with theme toggle & auth route switch
 * - Animated VYBE communication showcase on the left (desktop/tablet)
 * - Elevated glassmorphism form card on the right
 */
export default function AuthLayout() {
  const { pathname } = useLocation();
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const toggleTheme = useThemeStore((s) => s.toggle);
  const isSignup = pathname.startsWith('/signup');

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-background font-sans text-foreground antialiased">
      {/* Multi-layered Atmospheric Depth Background (zero pink/violet) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        {/* Slow-drifting mesh gradient wash for ambient depth */}
        <div className="vybe-mesh-drift absolute inset-[-15%] opacity-70 dark:opacity-100">
          <div className="absolute top-[8%] left-[12%] h-[420px] w-[560px] rounded-full bg-blue-500/[0.07] blur-3xl dark:bg-white/[0.04]" />
          <div className="absolute top-[35%] right-[8%] h-[380px] w-[480px] rounded-full bg-violet-500/[0.06] blur-3xl dark:bg-white/[0.03]" />
          <div className="absolute bottom-[5%] left-[38%] h-[340px] w-[520px] rounded-full bg-indigo-500/[0.05] blur-3xl dark:bg-white/[0.025]" />
        </div>
        <div className="vybe-orb-drift absolute -top-36 -left-24 h-[460px] w-[460px] rounded-full bg-blue-500/14 blur-3xl dark:bg-white/[0.04]" />
        <div className="vybe-orb-drift absolute top-1/3 -right-28 h-[420px] w-[420px] rounded-full bg-sky-500/12 blur-3xl [animation-delay:3s] dark:bg-white/[0.03]" />
        <div className="vybe-orb-drift absolute -bottom-36 left-1/3 h-[380px] w-[380px] rounded-full bg-violet-500/10 blur-3xl [animation-delay:6s] dark:bg-white/[0.03]" />
        {/* Sparse floating ambient particles */}
        {[
          { top: '18%', left: '22%', size: 4, delay: '0s', bg: 'bg-blue-400 dark:bg-white/40', glow: 'rgba(255,255,255,0.25)' },
          { top: '30%', left: '78%', size: 3, delay: '1.4s', bg: 'bg-violet-400 dark:bg-white/30', glow: 'rgba(255,255,255,0.2)' },
          { top: '62%', left: '14%', size: 3, delay: '2.6s', bg: 'bg-sky-400 dark:bg-white/30', glow: 'rgba(255,255,255,0.2)' },
          { top: '74%', left: '68%', size: 4, delay: '3.8s', bg: 'bg-indigo-400 dark:bg-white/40', glow: 'rgba(255,255,255,0.25)' },
          { top: '45%', left: '45%', size: 2, delay: '5s', bg: 'bg-blue-300 dark:bg-white/25', glow: 'rgba(255,255,255,0.2)' },
          { top: '85%', left: '30%', size: 3, delay: '6.2s', bg: 'bg-violet-300 dark:bg-white/30', glow: 'rgba(255,255,255,0.2)' },
        ].map((p, i) => (
          <span
            key={i}
            className={`vybe-particle-float absolute rounded-full ${p.bg} opacity-60 dark:opacity-80`}
            style={{
              top: p.top,
              left: p.left,
              width: p.size,
              height: p.size,
              animationDelay: p.delay,
              boxShadow: `0 0 8px 1px ${p.glow}`,
            }}
          />
        ))}
        {/* Vignette concentrates focus toward the centre stage */}
        <div className="vybe-vignette absolute inset-0" />
      </div>

      {/* Top Minimalist Header */}
      <header className="sticky top-0 z-50 flex w-full shrink-0 items-center justify-between border-b border-border/80 bg-secondary/75 px-4 py-2.5 backdrop-blur-xl sm:px-6">
        <Link to="/login" className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md">
            <Zap size={18} strokeWidth={2.5} />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-heading text-lg font-bold tracking-tight text-foreground">VYBE</span>
            <span className="hidden rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
              Encrypted Workspace
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <Link
            to={isSignup ? '/login' : '/signup'}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
          >
            <span>{isSignup ? 'Sign In' : 'Create Account'}</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Animated Communication Showcase (hidden on small mobile to keep form first) */}
          <div className="order-2 hidden md:block lg:order-1 lg:col-span-7">
            <VybeHeroShowcase />
          </div>

          {/* Right Column: Interactive Auth Card */}
          <div className="order-1 flex justify-center lg:order-2 lg:col-span-5">
            <div className="relative w-full max-w-[460px] rounded-3xl border border-border bg-card/95 p-7 shadow-2xl shadow-black/15 backdrop-blur-xl transition-all duration-300 hover:border-foreground/30 sm:p-8 dark:shadow-black/60">
              <div className="absolute top-0 right-6 left-6 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
              <Outlet />
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 mt-auto shrink-0 border-t border-border/80 bg-secondary/40 px-6 py-3 text-center text-xs text-muted-foreground backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
          <p>© {new Date().getFullYear()} Vybe Technologies. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link to="/login" className="transition-colors hover:text-foreground">Privacy Policy</Link>
            <Link to="/login" className="transition-colors hover:text-foreground">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
