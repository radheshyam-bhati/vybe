import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  Mail,
  Lock,
  ArrowRight,
  ShieldAlert,
  KeyRound,
  CircleCheck,
  ShieldCheck,
  Fingerprint
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import GoogleButton from '../../components/ui/GoogleButton.jsx';
import { passkeyService, isPasskeySupported } from '../../services/webauthn.service.js';
import { completeDesktopBrowserAuth } from '../../utils/desktopAuth.js';

function FieldIcon({ children }) {
  return (
    <span className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 items-center text-muted-foreground">
      {children}
    </span>
  );
}

const inputCls =
  'h-10 w-full rounded-xl border border-border bg-input pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground transition-all duration-200 hover:border-foreground/30 focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none';

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const googleLogin = useAuthStore((s) => s.googleLogin);
  const authStatus = useAuthStore((s) => s.status);
  const mfa = useAuthStore((s) => s.mfa);
  const submitMfa = useAuthStore((s) => s.submitMfa);
  const toast = useUiStore((s) => s.toast);
  const isDesktopHandoff = params.get('desktop_auth') === '1';
  const isDesktopApp = Boolean(window.vybeDesktop?.isDesktop && window.vybeDesktop?.openExternalAuth);
  const [desktopDeepLink, setDesktopDeepLink] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeySupported] = useState(isPasskeySupported);
  const [error, setError] = useState('');
  const [remember, setRemember] = useState(true);
  const [mfaCode, setMfaCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [authed, setAuthed] = useState(false);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { login: params.get('email') || '' }
  });
  const mfaForm = useForm();

  const dest = params.get('next') || '/';

  const finishAuth = async (delayMs = 900) => {
    if (isDesktopHandoff) {
      try {
        const link = await completeDesktopBrowserAuth();
        setDesktopDeepLink(link);
        setAuthed(true);
      } catch (e) {
        toast(e.message || 'Could not return to Vybe Desktop', 'error');
      }
      return;
    }
    setAuthed(true);
    if (delayMs > 0) {
      setTimeout(() => navigate(dest), delayMs);
    } else {
      navigate(dest);
    }
  };

  useEffect(() => {
    if (isDesktopHandoff && authStatus === 'authed' && !desktopDeepLink) {
      completeDesktopBrowserAuth()
        .then((link) => {
          setDesktopDeepLink(link);
          setAuthed(true);
        })
        .catch(() => {});
    }
  }, [isDesktopHandoff, authStatus, desktopDeepLink]);

  const onLogin = async ({ login: identifier, password }) => {
    setError('');
    try {
      const result = await login(identifier, password);
      if (result?.mfaRequired) return;
      await finishAuth(900);
    } catch (e) {
      if (e?.data?.accountNotFound && identifier?.includes('@')) {
        toast('No account found with this email — redirecting to Sign Up', 'info');
        const qs = new URLSearchParams({ email: identifier });
        if (isDesktopHandoff) qs.set('desktop_auth', '1');
        navigate('/signup?' + qs.toString());
        return;
      }
      setError(e.message || 'Login failed');
      toast(e.message || 'Login failed', 'error');
    }
  };

  const onPasskey = async () => {
    setError('');
    setPasskeyLoading(true);
    try {
      await useAuthStore.getState().passkeyLogin(() => passkeyService.loginWithPasskey());
      await finishAuth(900);
    } catch (e) {
      if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') {
        setError('Passkey prompt was cancelled.');
      } else {
        setError(e.message || 'Passkey sign-in failed');
        toast(e.message || 'Passkey sign-in failed', 'error');
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  const onGoogle = async (idToken) => {
    setError('');
    setGoogleLoading(true);
    try {
      await googleLogin(idToken);
      await finishAuth(0);
    } catch (e) {
      setError(e.message || 'Google sign-in failed');
      toast(e.message || 'Google sign-in failed', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  const onMfa = async ({ code }) => {
    try {
      await submitMfa(code.trim(), remember);
      await finishAuth(900);
    } catch (e) {
      toast(e.message || 'Verification failed', 'error');
    }
  };

  /* ---------- MFA verification ---------- */
  if (mfa && !authed) {
    return (
      <form onSubmit={mfaForm.handleSubmit(onMfa)} className="space-y-6">
        <div className="space-y-2">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary">
            <ShieldAlert size={20} />
          </div>
          <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">
            {useBackupCode ? 'Backup Recovery Code' : 'Multi-Factor Auth'}
          </h2>
          <p className="text-xs text-muted-foreground">
            {useBackupCode
              ? 'Enter one of your saved backup codes. Each code can only be used once.'
              : 'Your account is fortified with MFA. Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
            {error}
          </div>
        )}

        {useBackupCode ? (
          <input
            type="text"
            required
            autoFocus
            autoComplete="off"
            placeholder="XXXX-XXXX-XXXX"
            onChange={(e) => {
              const v = e.target.value;
              setMfaCode(v);
              mfaForm.setValue('code', v, { shouldValidate: true });
            }}
            className="w-full rounded-lg border border-border bg-input px-4 py-3 text-center font-mono text-sm tracking-widest text-primary placeholder:text-muted-foreground transition-all focus:border-border focus:ring-1 focus:ring-ring focus:outline-none"
          />
        ) : (
          <div className="flex justify-between gap-2.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <input
                key={i}
                type="text"
                inputMode="numeric"
                maxLength={1}
                required
                value={mfaCode[i] || ''}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(-1);
                  const next = (mfaCode + '      ').slice(0, 6).split('');
                  next[i] = v;
                  const code = next.join('').replace(/\s/g, '');
                  setMfaCode(code);
                  mfaForm.setValue('code', code, { shouldValidate: true });
                  if (v && i < 5) e.target.nextElementSibling?.focus();
                }}
                className="h-12 w-12 rounded-lg border border-border bg-input text-center font-mono text-xl font-bold text-primary transition-all focus:border-border focus:ring-1 focus:ring-ring focus:outline-none"
              />
            ))}
          </div>
        )}
        <input type="hidden" {...mfaForm.register('code', { required: 'Enter the verification code' })} />

        <div className="space-y-3">
          <button
            type="submit"
            disabled={mfaForm.formState.isSubmitting || !mfaCode.trim() || (!useBackupCode && mfaCode.length < 6)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all duration-200 hover:opacity-95 hover:shadow-lg hover:shadow-primary/25 active:scale-[0.99] disabled:opacity-50"
          >
            <span>Verify and Establish Session</span>
            <KeyRound size={16} />
          </button>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => { setUseBackupCode((v) => !v); setMfaCode(''); mfaForm.setValue('code', ''); }}
              className="transition-colors hover:text-primary"
            >
              {useBackupCode ? 'Use authenticator code' : 'Use backup recovery code'}
            </button>
            <Link to="/login" className="transition-colors hover:text-primary">
              Cancel
            </Link>
          </div>
        </div>
      </form>
    );
  }

  /* ---------- Success ---------- */
  if (authed) {
    return (
      <div className="space-y-6 py-4 text-center">
        <div className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
          <CircleCheck size={36} />
        </div>
        <div className="space-y-2">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Identity Authenticated</h2>
          <p className="text-xs text-muted-foreground">
            Your cryptographic keys have been generated and the security handshake is complete.
          </p>
        </div>
        <div className="space-y-2 rounded-lg border border-border bg-secondary p-4 text-left">
          <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
            <span>SESSION STATUS</span>
            <span className="font-bold text-emerald-500">SECURE / ACTIVE</span>
          </div>
          <div className="font-mono text-xs break-all text-primary">vybe_session_active</div>
        </div>
        {desktopDeepLink ? (
          <a
            href={desktopDeepLink}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90"
          >
            <span>Open Vybe Desktop App</span>
            <ArrowRight size={16} />
          </a>
        ) : (
          <button
            onClick={() => navigate(dest)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90"
          >
            <span>Enter Vybe Workspace</span>
            <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  /* ---------- Sign in ---------- */
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-heading text-xl font-bold tracking-tight text-primary">Sign In</h2>
        <p className="text-xs text-muted-foreground">
          Welcome back. Enter your credentials to access your secure workspace.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
          {error}
        </div>
      )}

      {/* Social Authentication */}
      <div className={googleLoading ? 'opacity-50 pointer-events-none' : ''}>
        <GoogleButton onToken={onGoogle} />
      </div>

      {passkeySupported && (
        <button
          type="button"
          onClick={onPasskey}
          disabled={passkeyLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-semibold text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-foreground/30 hover:bg-accent active:translate-y-0 disabled:opacity-50"
        >
          <Fingerprint size={16} />
          <span>{passkeyLoading ? 'Waiting for passkey…' : 'Sign in with a passkey'}</span>
        </button>
      )}

      <div className="my-2.5 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
          or email credentials
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleSubmit(onLogin)} className="space-y-3">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Workspace Email</label>
          <div className="relative">
            <FieldIcon><Mail size={15} /></FieldIcon>
            <input
              type="email"
              required
              placeholder="name@company.com"
              autoComplete="username"
              className={inputCls}
              {...register('login', { required: 'Email or username is required' })}
            />
          </div>
          {errors.login && <p className="text-xs text-destructive">{errors.login.message}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-muted-foreground">Password</label>
            <Link to="/forgot-password" className="text-[11px] text-muted-foreground transition-colors hover:text-primary">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <FieldIcon><Lock size={15} /></FieldIcon>
            <input
              type="password"
              required
              placeholder="••••••••••••"
              autoComplete="current-password"
              className={inputCls}
              {...register('password', { required: 'Password is required' })}
            />
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 rounded border-border bg-input accent-primary focus:ring-0 focus:ring-offset-0"
            />
            <span className="text-xs text-muted-foreground">Trust this browser for 30 days</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/25 transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95 hover:shadow-lg hover:shadow-primary/30 active:translate-y-0 disabled:opacity-50"
        >
          <span>{isSubmitting ? 'Signing in…' : 'Sign In to Workspace'}</span>
          <ArrowRight size={16} />
        </button>
      </form>

      <div className="pt-2 text-center">
        <p className="text-xs text-muted-foreground">
          Don't have an account?{' '}
          {isDesktopApp ? (
            <button
              type="button"
              onClick={() =>
                window.vybeDesktop.openExternalAuth(`${window.location.origin}/signup?desktop_auth=1`)
              }
              className="cursor-pointer font-semibold text-primary hover:underline"
            >
              Create an account
            </button>
          ) : (
            <Link
              to={isDesktopHandoff ? '/signup?desktop_auth=1' : '/signup'}
              className="font-semibold text-primary hover:underline"
            >
              Create an account
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}
