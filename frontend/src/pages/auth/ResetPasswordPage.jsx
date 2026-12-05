import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authService } from '../../services/auth.service.js';
import { useUiStore } from '../../store/uiStore.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';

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
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Choose a new password</h2>
        <p className="text-sm text-zinc-400">Use at least 8 characters with letters and numbers.</p>
      </div>
      <Input
        id="password"
        label="New password"
        type="password"
        autoComplete="new-password"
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
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...register('confirm', {
          required: 'Please confirm your password',
          validate: (v) => v === getValues('password') || 'Passwords do not match'
        })}
      />
      <Button type="submit" loading={isSubmitting} className="w-full">
        Update password
      </Button>
      <Link to="/login" className="block text-center text-sm text-brand-400 hover:text-brand-300">
        Back to sign in
      </Link>
    </form>
  );
}
