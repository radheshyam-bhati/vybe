import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { User, Mail, Lock, Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';
import { authService } from '../../services/auth.service.js';
import { invitationService } from '../../services/invitation.service.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import GoogleButton from '../../components/ui/GoogleButton.jsx';
import { completeDesktopBrowserAuth } from '../../utils/desktopAuth.js';

const inputCls =
  'h-12 w-full rounded-xl border border-border bg-input pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground transition-all duration-200 hover:border-foreground/30 focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none disabled:opacity-50';

function FieldIcon({ children }) {
  return (
    <span className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 items-center text-muted-foreground">
      {children}
    </span>
  );
}

export default function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') || '';
  const isDesktopHandoff = params.get('desktop_auth') === '1';
  const authStatus = useAuthStore((s) => s.status);
  const [desktopDeepLink, setDesktopDeepLink] = useState('');
  const [inviteInfo, setInviteInfo] = useState(null);
  const googleLogin = useAuthStore((s) => s.googleLogin);
  const toast = useUiStore((s) => s.toast);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const { register, handleSubmit, setValue, formState: { errors, isSubmitting }, getValues } = useForm({
    defaultValues: { email: params.get('email') || '' }
  });

  useEffect(() => {
    if (!inviteToken) return;
    invitationService.validate(inviteToken)
      .then((info) => {
        if (info?.valid) {
          setInviteInfo(info);
          if (info.recipientEmail) {
            setValue('email', info.recipientEmail);
          }
        }
      })
      .catch(() => {});
  }, [inviteToken, setValue]);

  useEffect(() => {
    if (isDesktopHandoff && authStatus === 'authed' && !desktopDeepLink) {
      completeDesktopBrowserAuth()
        .then((link) => setDesktopDeepLink(link))
        .catch(() => {});
    }
  }, [isDesktopHandoff, authStatus, desktopDeepLink]);

  const onSignup = async (values) => {
    try {
      const user = await authService.signup({
        email: values.email,
        username: values.username,
        password: values.password,
        displayName: values.displayName,
        ...(inviteToken ? { inviteToken } : {})
      });
      useAuthStore.setState({ user, status: 'authed', mfa: null });
      toast('Account created!', 'success');
      if (isDesktopHandoff) {
        const link = await completeDesktopBrowserAuth();
        setDesktopDeepLink(link);
        return;
      }
      navigate('/');
    } catch (e) {
      if (e?.status === 409 && e?.message?.toLowerCase().includes('email')) {
        toast('This email already exists — please sign in', 'error');
        const qs = new URLSearchParams({ email: values.email });
        if (isDesktopHandoff) qs.set('desktop_auth', '1');
        navigate('/login?' + qs.toString());
        return;
      }
      toast(e.message || 'Signup failed', 'error');
    }
  };

  const onGoogle = async (idToken) => {
    setGoogleLoading(true);
    try {
      await googleLogin(idToken);
      if (isDesktopHandoff) {
        const link = await completeDesktopBrowserAuth();
        setDesktopDeepLink(link);
        return;
      }
      navigate('/');
    } catch (e) {
      toast(e.message || 'Google sign-in failed', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  if (desktopDeepLink) {
    return (
      <div className="space-y-4 py-8 text-center">
        <h2 className="font-heading text-2xl font-bold text-foreground">Opening Vybe Desktop</h2>
        <p className="text-xs text-muted-foreground">
          Account ready! Returning to the Vybe desktop app…
        </p>
        <a
          href={desktopDeepLink}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
        >
          Open Vybe Desktop App
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">Create Account</h2>
        <p className="text-xs text-muted-foreground">
          Join Vybe and claim your custom workspace and display handle.
        </p>
      </div>

      {inviteInfo && (
        <div className="flex items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-3 text-xs">
          <Sparkles size={15} className="mt-0.5 shrink-0 text-primary" />
          <div>
            <p className="font-semibold text-foreground">
              {inviteInfo.inviterName} invited you to Vybe
            </p>
            {inviteInfo.message && (
              <p className="mt-0.5 text-muted-foreground italic">&ldquo;{inviteInfo.message}&rdquo;</p>
            )}
          </div>
        </div>
      )}

      <div className={googleLoading ? 'pointer-events-none opacity-50' : ''}>
        <GoogleButton onToken={onGoogle} label="Continue with Google" />
      </div>

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleSubmit(onSignup)} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Full Name</label>
          <div className="relative">
            <FieldIcon><User size={15} /></FieldIcon>
            <input
              type="text"
              required
              placeholder="Ankit"
              autoComplete="name"
              className={inputCls}
              {...register('displayName', { required: 'Display name is required', minLength: { value: 2, message: 'At least 2 characters' } })}
            />
          </div>
          {errors.displayName && <p className="text-xs text-destructive">{errors.displayName.message}</p>}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Email Address</label>
          <div className="relative">
            <FieldIcon><Mail size={15} /></FieldIcon>
            <input
              type="email"
              required
              placeholder="ankit@company.com"
              autoComplete="email"
              className={inputCls}
              {...register('email', {
                required: 'Email is required',
                pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' }
              })}
            />
          </div>
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Username</label>
          <div className="relative">
            <FieldIcon><User size={15} /></FieldIcon>
            <input
              type="text"
              required
              placeholder="ankit"
              autoComplete="username"
              className={`${inputCls} pl-10`}
              {...register('username', {
                required: 'Username is required',
                pattern: { value: /^[a-zA-Z0-9_]{3,20}$/, message: '3–20 chars, letters/numbers/underscore' }
              })}
            />
          </div>
          {errors.username && <p className="text-xs text-destructive">{errors.username.message}</p>}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Choose Password</label>
          <div className="relative">
            <FieldIcon><Lock size={15} /></FieldIcon>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="Min. 12 chars (A-Z, a-z, 0-9, !@#$)"
              autoComplete="new-password"
              className={`${inputCls} pr-10`}
              {...register('password', {
                required: 'Password is required',
                validate: (v) =>
                  v.length >= 12 &&
                  /[A-Z]/.test(v) &&
                  /[a-z]/.test(v) &&
                  /[0-9]/.test(v) &&
                  /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(v)
                    ? true
                    : 'Min. 12 chars with uppercase, lowercase, number, and symbol'
              })}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Confirm Password</label>
          <div className="relative">
            <FieldIcon><Lock size={15} /></FieldIcon>
            <input
              type={showConfirm ? 'text' : 'password'}
              required
              placeholder="Repeat your password"
              autoComplete="new-password"
              className={`${inputCls} pr-10`}
              {...register('confirm', {
                required: 'Please confirm your password',
                validate: (v) => v === getValues('password') || 'Passwords do not match'
              })}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.confirm && <p className="text-xs text-destructive">{errors.confirm.message}</p>}
        </div>

        <div className="text-xs leading-relaxed text-muted-foreground">
          By signing up, you agree to our{' '}
          <Link to="/login" className="font-medium text-foreground hover:underline">Terms of Service</Link> and{' '}
          <Link to="/login" className="font-medium text-foreground hover:underline">Privacy Policy</Link>.
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
        >
          <span>{isSubmitting ? 'Creating account…' : 'Create Account'}</span>
          <ShieldCheck size={16} />
        </button>
      </form>

      <div className="pt-1 text-center">
        <p className="text-xs text-muted-foreground">
          Already have an account?{' '}
          <Link
            to={isDesktopHandoff ? '/login?desktop_auth=1' : '/login'}
            className="font-semibold text-foreground hover:underline"
          >
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
