import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleCheck, TriangleAlert, ArrowRight } from 'lucide-react';
import { authService } from '../../services/auth.service.js';
import Spinner from '../../components/ui/Spinner.jsx';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState('verifying'); // verifying | success | error
  const [resendEmail, setResendEmail] = useState('');
  const [resendState, setResendState] = useState('idle'); // idle | sending | sent | error

  async function resend(e) {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResendState('sending');
    try {
      await authService.resendVerification(resendEmail.trim());
      setResendState('sent');
    } catch {
      setResendState('error');
    }
  }

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      setState('error');
      return;
    }
    authService
      .verifyEmail(token)
      .then(() => setState('success'))
      .catch(() => setState('error'));
  }, [params]);

  if (state === 'verifying') {
    return (
      <div className="flex flex-col items-center gap-4 py-8">
        <Spinner size="lg" />
        <p className="text-sm text-muted-foreground">Verifying your email…</p>
      </div>
    );
  }

  if (state === 'success') {
    return (
      <div className="space-y-6 py-4 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
          <CircleCheck size={36} />
        </div>
        <div className="space-y-2">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Email Verified</h2>
          <p className="text-xs text-muted-foreground">Your account is ready. Sign in to start chatting.</p>
        </div>
        <Link
          to="/login"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90"
        >
          <span>Continue to Sign In</span>
          <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 py-4 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-destructive/20 bg-destructive/10 text-destructive">
        <TriangleAlert size={36} />
      </div>
      <div className="space-y-2">
        <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Verification Link Invalid</h2>
        <p className="text-xs text-muted-foreground">
          This link may be expired or already used. Try signing in — you can request a new link.
        </p>
      </div>
      <Link
        to="/login"
        className="block w-full rounded-lg border border-border bg-secondary px-4 py-2.5 text-center text-xs font-semibold text-primary transition-all hover:bg-accent"
      >
        Go to Sign In
      </Link>

      <form onSubmit={resend} className="space-y-2 border-t border-border pt-4 text-left">
        <p className="text-xs font-medium text-muted-foreground">Need a new verification link?</p>
        <div className="flex gap-2">
          <input
            type="email"
            required
            value={resendEmail}
            onChange={(e) => setResendEmail(e.target.value)}
            placeholder="you@example.com"
            className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
          />
          <button
            type="submit"
            disabled={resendState === 'sending' || resendState === 'sent'}
            className="shrink-0 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {resendState === 'sending' ? '…' : resendState === 'sent' ? 'Sent' : 'Resend'}
          </button>
        </div>
        {resendState === 'sent' && <p className="text-[11px] text-emerald-500">Verification email sent.</p>}
        {resendState === 'error' && <p className="text-[11px] text-destructive">Could not send. Try again.</p>}
      </form>
    </div>
  );
}
