import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Mail, Send, CircleCheck } from 'lucide-react';
import { authService } from '../../services/auth.service.js';

const inputCls =
  'w-full rounded-lg border border-border bg-input py-2.5 pr-4 pl-10 text-sm text-primary placeholder:text-muted-foreground transition-all focus:border-border focus:ring-1 focus:ring-ring focus:outline-none';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  const onSubmit = async ({ email }) => {
    try {
      await authService.forgotPassword(email);
      setSent(true);
    } catch {
      // Don't reveal whether an account exists
      setSent(true);
    }
  };

  if (sent) {
    return (
      <div className="space-y-6 py-4 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
          <CircleCheck size={36} />
        </div>
        <div className="space-y-2">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Check your email</h2>
          <p className="text-xs text-muted-foreground">
            If an account exists for that address, we've sent a password reset link.
          </p>
        </div>
        <Link
          to="/login"
          className="block w-full rounded-lg border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-primary transition-all hover:bg-accent"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Recover Password</h2>
        <p className="text-xs text-muted-foreground">
          Enter your verified email. We will dispatch a cryptographic reset package.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-muted-foreground">Email Address</label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 items-center text-muted-foreground">
              <Mail size={15} />
            </span>
            <input
              type="email"
              required
              placeholder="name@company.com"
              autoComplete="email"
              className={inputCls}
              {...register('email', { required: 'Email is required', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' } })}
            />
          </div>
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90 disabled:opacity-50"
        >
          <span>Dispatch Recovery Link</span>
          <Send size={16} />
        </button>

        <Link
          to="/login"
          className="block w-full rounded-lg border border-border bg-secondary px-4 py-2.5 text-center text-xs font-semibold text-primary transition-all hover:bg-accent"
        >
          Back to Sign In
        </Link>
      </form>
    </div>
  );
}
