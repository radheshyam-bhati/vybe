import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authService } from '../../services/auth.service.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import GoogleButton from '../../components/ui/GoogleButton.jsx';

export default function SignupPage() {
  const navigate = useNavigate();
  const googleLogin = useAuthStore((s) => s.googleLogin);
  const toast = useUiStore((s) => s.toast);
  const [googleLoading, setGoogleLoading] = useState(false);

  const { register, handleSubmit, formState: { errors, isSubmitting }, getValues } = useForm();

  const onSignup = async (values) => {
    try {
      await authService.signup({
        email: values.email,
        username: values.username,
        password: values.password,
        displayName: values.displayName
      });
      toast('Account created — check your email to verify', 'success');
      navigate('/verify-email?email=' + encodeURIComponent(values.email));
    } catch (e) {
      toast(e.message || 'Signup failed', 'error');
    }
  };

  const onGoogle = async (idToken) => {
    setGoogleLoading(true);
    try {
      await googleLogin(idToken);
      navigate('/');
    } catch (e) {
      toast(e.message || 'Google sign-in failed', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSignup)} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Create your account</h2>
        <p className="text-sm text-zinc-400">Start messaging privately</p>
      </div>

      <Input
        id="displayName"
        label="Display name"
        placeholder="Alex Rivera"
        autoComplete="name"
        error={errors.displayName?.message}
        {...register('displayName', { required: 'Display name is required', minLength: { value: 2, message: 'At least 2 characters' } })}
      />
      <Input
        id="email"
        label="Email"
        type="email"
        placeholder="you@example.com"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email', {
          required: 'Email is required',
          pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' }
        })}
      />
      <Input
        id="username"
        label="Username"
        placeholder="alexrivera"
        autoComplete="username"
        hint="3–20 characters: letters, numbers, underscores"
        error={errors.username?.message}
        {...register('username', {
          required: 'Username is required',
          pattern: { value: /^[a-zA-Z0-9_]{3,20}$/, message: '3–20 chars, letters/numbers/underscore' }
        })}
      />
      <Input
        id="password"
        label="Password"
        type="password"
        placeholder="••••••••"
        autoComplete="new-password"
        hint="At least 8 characters, with letters and numbers"
        error={errors.password?.message}
        {...register('password', {
          required: 'Password is required',
          validate: (v) =>
            /[A-Za-z]/.test(v) && /[0-9]/.test(v) && v.length >= 8
              ? true
              : 'At least 8 characters with letters and numbers'
        })}
      />
      <Input
        id="confirm"
        label="Confirm password"
        type="password"
        placeholder="••••••••"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...register('confirm', {
          required: 'Please confirm your password',
          validate: (v) => v === getValues('password') || 'Passwords do not match'
        })}
      />

      <Button type="submit" loading={isSubmitting} className="w-full">
        Create account
      </Button>

      <div className="flex items-center gap-3 py-1">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-xs text-zinc-500">or</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className={googleLoading ? 'pointer-events-none opacity-50' : ''}>
        <GoogleButton onToken={onGoogle} label="Sign up with Google" />
      </div>

      <p className="pt-2 text-center text-sm text-zinc-400">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-brand-400 hover:text-brand-300">
          Sign in
        </Link>
      </p>
    </form>
  );
}
