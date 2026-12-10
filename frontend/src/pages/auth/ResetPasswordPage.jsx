import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Lock, ArrowRight } from 'lucide-react';
import { authService } from '../../services/auth.service.js';
import { useUiStore } from '../../store/uiStore.js';

const inputCls =
  'w-full rounded-lg border border-border bg-input py-2.5 pr-4 pl-10 text-sm text-primary placeholder:text-muted-foreground transition-all focus:border-border focus:ring-1 focus:ring-ring focus:outline-none';

function PasswordField({ id, label, register, error, autoComplete }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-muted-foreground">{label}</label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 items-center text-muted-foreground">
          <Lock size={15} />
        </span>
        <input
          id={id}
          type="password"
          required
          autoComplete={autoComplete}
          className={inputCls}
          {...register}
        />
      </div>
      {error && <p className="text-xs text-destructive">{error.message}</p>}
    </div>
  );
}

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toast = useUiStore((s) => s.toast);
  const { register, handleSubmit, formState: { errors, isSubmitting }, getValues } = useForm();

  const onSubmit = async ({ password }) => {
    try {
      await authService.resetPassword({
        token: params.get('token') || '',
        password
      });
      toast('Password updated — sign in with your new password', 'success');
      navigate('/login');
    } catch (e) {
      toast(e.message || 'Reset failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="font-heading text-2xl font-bold tracking-tight text-primary">Choose a New Password</h2>
        <p className="text-xs text-muted-foreground">Use at least 8 characters with letters and numbers.</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <PasswordField
          id="password"
          label="New Password"
          autoComplete="new-password"
          error={errors.password}
          register={register('password', {
            required: 'Password is required',
            validate: (v) =>
              /[A-Za-z]/.test(v) && /[0-9]/.test(v) && v.length >= 8
                ? true
                : 'At least 8 characters with letters and numbers'
          })}
        />
        <PasswordField
          id="confirm"
          label="Confirm New Password"
          autoComplete="new-password"
          error={errors.confirm}
          register={register('confirm', {
            required: 'Please confirm your password',
            validate: (v) => v === getValues('password') || 'Passwords do not match'
          })}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
        >
          <span>Update Password</span>
          <ArrowRight size={16} />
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
