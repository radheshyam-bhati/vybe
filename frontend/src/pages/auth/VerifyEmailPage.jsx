import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authService } from '../../services/auth.service.js';
import Spinner from '../../components/ui/Spinner.jsx';
import Button from '../../components/ui/Button.jsx';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState('verifying'); // verifying | success | error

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
      <div className="flex flex-col items-center gap-4 py-6">
        <Spinner size="lg" />
        <p className="text-sm text-zinc-400">Verifying your email…</p>
      </div>
    );
  }

  if (state === 'success') {
    return (
      <div className="space-y-4 text-center">
        <div className="text-4xl">✅</div>
        <h2 className="text-lg font-semibold text-white">Email verified</h2>
        <p className="text-sm text-zinc-400">Your account is ready. Sign in to start chatting.</p>
        <Link to="/login">
          <Button className="w-full">Continue to sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <div className="text-4xl">⚠️</div>
      <h2 className="text-lg font-semibold text-white">Verification link invalid</h2>
      <p className="text-sm text-zinc-400">
        This link may be expired or already used. Try signing in — you can request a new link.
      </p>
      <Link to="/login" className="block text-sm font-semibold text-brand-400 hover:text-brand-300">
        Go to sign in
      </Link>
    </div>
  );
}
