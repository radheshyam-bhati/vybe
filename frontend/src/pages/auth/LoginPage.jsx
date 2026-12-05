import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import GoogleButton from '../../components/ui/GoogleButton.jsx';

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const googleLogin = useAuthStore((s) => s.googleLogin);
  const mfa = useAuthStore((s) => s.mfa);
  const submitMfa = useAuthStore((s) => s.submitMfa);
  const toast = useUiStore((s) => s.toast);
  const [googleLoading, setGoogleLoading] = useState(false);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const mfaForm = useForm();

  const onLogin = async ({ login: identifier, password }) => {
    try {
      const result = await login(identifier, password);
      if (!result?.mfaRequired) navigate(params.get('next') || '/');
    } catch (e) {
      toast(e.message || 'Login failed', 'error');
    }
  };

  const onGoogle = async (idToken) => {
    setGoogleLoading(true);
    try {
      await googleLogin(idToken);
      navigate(params.get('next') || '/');
    } catch (e) {
      toast(e.message || 'Google sign-in failed', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  const onMfa = async ({ code }) => {
    try {
      await submitMfa(code, true);
      navigate('/');
    } catch (e) {
      toast(e.message || 'Verification failed', 'error');
    }
  };

  if (mfa) {
    return (
      <form onSubmit={mfaForm.handleSubmit(onMfa)} className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Two-factor verification</h2>
        <p className="text-sm text-zinc-400">Enter the code from your authenticator app.</p>
        <Input
          id="code"
          label="Verification code"
          placeholder="123456"
          autoComplete="one-time-code"
          error={mfaForm.formState.errors.code?.message}
          {...mfaForm.register('code', { required: 'Code is required', minLength: { value: 6, message: 'Invalid code' } })}
        />
        <Button type="submit" loading={mfaForm.formState.isSubmitting} className="w-full">
          Verify
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit(onLogin)} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Welcome back</h2>
        <p className="text-sm text-zinc-400">Sign in to continue to Vybe</p>
      </div>

      <Input
        id="login"
        label="Email or username"
        placeholder="you@example.com"
        autoComplete="username"
        error={errors.login?.message}
        {...register('login', { required: 'Email or username is required' })}
      />
      <Input
        id="password"
        label="Password"
        type="password"
        placeholder="••••••••"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password', { required: 'Password is required' })}
      />

      <div className="flex items-center justify-between text-sm">
        <label className="flex items-center gap-2 text-zinc-400">
          <input type="checkbox" className="accent-brand-500" defaultChecked />
          Remember me
        </label>
        <Link to="/forgot-password" className="text-brand-400 hover:text-brand-300">
          Forgot password?
        </Link>
      </div>

      <Button type="submit" loading={isSubmitting} className="w-full">
        Sign in
      </Button>

      <div className="flex items-center gap-3 py-1">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-xs text-zinc-500">or</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className={googleLoading ? 'opacity-50 pointer-events-none' : ''}>
        <GoogleButton onToken={onGoogle} />
      </div>

      <p className="pt-2 text-center text-sm text-zinc-400">
        New to Vybe?{' '}
        <Link to="/signup" className="font-semibold text-brand-400 hover:text-brand-300">
          Create an account
        </Link>
      </p>
    </form>
  );
}
