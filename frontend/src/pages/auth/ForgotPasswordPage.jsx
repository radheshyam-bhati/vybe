import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authService } from '../../services/auth.service.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';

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
      <div className="space-y-4 text-center">
        <div className="text-4xl">📬</div>
        <h2 className="text-lg font-semibold text-white">Check your email</h2>
        <p className="text-sm text-zinc-400">
          If an account exists for that address, we've sent a password reset link.
        </p>
        <Link to="/login" className="block text-sm font-semibold text-brand-400 hover:text-brand-300">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Reset your password</h2>
        <p className="text-sm text-zinc-400">
          Enter your email and we'll send you a reset link.
        </p>
      </div>
      <Input
        id="email"
        label="Email"
        type="email"
        placeholder="you@example.com"
        error={errors.email?.message}
        {...register('email', { required: 'Email is required', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' } })}
      />
      <Button type="submit" loading={isSubmitting} className="w-full">
        Send reset link
      </Button>
      <Link to="/login" className="block text-center text-sm text-brand-400 hover:text-brand-300">
        Back to sign in
      </Link>
    </form>
  );
}
