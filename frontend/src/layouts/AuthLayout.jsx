import { Link, Outlet } from 'react-router-dom';
import {
  Zap,
  ArrowRight,
  Shield,
  Activity,
  Monitor,
  Check
} from 'lucide-react';

/**
 * Split-screen auth shell matching the approved preview: minimal top bar,
 * brand pitch on the left (desktop), form card on the right, footer.
 */
export default function AuthLayout() {
  return (
    <div className="flex min-h-full w-full flex-col overflow-x-hidden bg-background font-sans text-foreground antialiased">
      {/* Top Minimalist Header */}
      <header className="sticky top-0 z-50 flex w-full items-center justify-between border-b border-border bg-secondary/80 px-6 py-4 backdrop-blur-md">
        <Link to="/login" className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-lg shadow-brand-600/25">
            <Zap size={18} strokeWidth={2.5} />
          </div>
          <div className="flex items-center">
            <span className="font-heading text-lg font-bold tracking-tight text-primary">VYBE</span>
            <span className="ml-1.5 rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              v1.2.0-PROD
            </span>
          </div>
        </Link>
        <div className="flex items-center gap-4">
          <Link
            to="/"
            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary"
          >
            <span>Bypass to App</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-12 md:px-8">
        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Column: Premium Brand Pitch */}
          <div className="hidden space-y-8 lg:col-span-6 lg:block">
            <div className="space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-primary">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                End-to-End Encrypted Network
              </span>
              <h1 className="font-heading text-4xl font-extrabold leading-tight tracking-tight text-primary text-balance md:text-5xl">
                The Secure Space for High-Fidelity Communication
              </h1>
              <p className="max-w-lg text-base text-pretty text-muted-foreground">
                Experience ultra-low latency calls, zero-knowledge encrypted workspaces, and
                crystal-clear screen sharing. Designed for teams who demand privacy and speed.
              </p>
            </div>

            <div className="space-y-4 border-t border-border pt-8">
              <div className="flex items-start gap-4">
                <div className="rounded-lg border border-border bg-card p-2.5 text-primary">
                  <Shield size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-primary">Zero-Knowledge Cryptography</h3>
                  <p className="text-xs text-muted-foreground">
                    Every chat session and video call is sealed with dynamic, decentralized keys.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="rounded-lg border border-border bg-card p-2.5 text-primary">
                  <Activity size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-primary">High-Performance Engine</h3>
                  <p className="text-xs text-muted-foreground">
                    Sub-100ms global latency powered by distributed WebRTC & LiveKit routing nodes.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="rounded-lg border border-border bg-card p-2.5 text-primary">
                  <Monitor size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-primary">Multi-Device Synergy</h3>
                  <p className="text-xs text-muted-foreground">
                    Fluid state preservation across web, desktop, and mobile companion views.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Check size={14} className="text-emerald-500" /> End-to-end encrypted by default
              </span>
              <span className="flex items-center gap-1.5">
                <Check size={14} className="text-emerald-500" /> Self-hostable infrastructure
              </span>
            </div>
          </div>

          {/* Right Column: Interactive Forms Wrapper */}
          <div className="flex justify-center lg:col-span-6">
            <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card/95 p-8 shadow-2xl shadow-brand-950/20 backdrop-blur-xl">
              {/* Inner Glow Accent */}
              <div className="absolute top-0 right-0 left-0 h-px bg-gradient-to-r from-transparent via-brand-500/40 to-transparent" />
              <Outlet />
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-border bg-secondary/30 px-8 py-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
          <p>© 2025 Vybe Technologies Inc. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link to="/login" className="transition-colors hover:text-primary">Privacy Policy</Link>
            <Link to="/login" className="transition-colors hover:text-primary">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
