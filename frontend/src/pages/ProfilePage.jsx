import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import settingsService from '../services/settings.service.js';
import Avatar from '../components/ui/Avatar.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const refreshUser = useAuthStore((s) => s.fetchMe);
  const toast = useUiStore((s) => s.toast);

  const [form, setForm] = useState({ displayName: '', statusMessage: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Password change
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);

  const fileRef = useRef(null);

  useEffect(() => {
    if (user) setForm({ displayName: user.displayName || '', statusMessage: user.statusMessage || '' });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  async function saveProfile(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await settingsService.updateProfile({
        displayName: form.displayName.trim(),
        statusMessage: form.statusMessage.trim()
      });
      await refreshUser?.();
      toast('Profile updated', 'success');
    } catch (err) {
      toast(err.message || 'Could not update profile', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function onPickAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await settingsService.uploadAvatar(file);
      await refreshUser?.();
      toast('Avatar updated', 'success');
    } catch (err) {
      toast(err.message || 'Avatar upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    if (pw.newPassword.length < 8) {
      toast('New password must be at least 8 characters', 'error');
      return;
    }
    if (pw.newPassword !== pw.confirm) {
      toast('Passwords do not match', 'error');
      return;
    }
    setPwBusy(true);
    try {
      await settingsService.changePassword(pw.currentPassword, pw.newPassword);
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast('Password changed', 'success');
    } catch (err) {
      toast(err.message || 'Could not change password', 'error');
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Cover + identity header */}
      <div className="relative">
        <div className="h-32 w-full bg-gradient-to-r from-violet-600/40 via-indigo-600/30 to-sky-600/40" />
        <div className="px-6 pb-6">
          <div className="flex flex-wrap items-end gap-4">
            <div className="relative -mt-14">
              <Avatar name={user.displayName} src={user.avatarUrl} size={104} className="ring-4 ring-zinc-950" />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                title="Change avatar"
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-zinc-800 text-sm text-white shadow-lg transition hover:bg-zinc-700 disabled:opacity-60"
              >
                {uploading ? <Spinner className="h-3.5 w-3.5" /> : '📷'}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickAvatar} />
            </div>
            <div className="pb-1">
              <h1 className="text-xl font-bold text-white">{user.displayName || user.username}</h1>
              <p className="text-sm text-zinc-500">
                @{user.username} · {user.email}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-6 pb-10">
        {/* Profile form */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Profile information</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Display name</label>
              <input
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                maxLength={50}
                className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Status message</label>
              <input
                value={form.statusMessage}
                onChange={(e) => setForm((f) => ({ ...f, statusMessage: e.target.value }))}
                maxLength={140}
                placeholder="What's on your mind?"
                className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </section>

        {/* Password */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Change password</h2>
          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Current password</label>
              <input
                type="password"
                value={pw.currentPassword}
                onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))}
                autoComplete="current-password"
                className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">New password</label>
                <input
                  type="password"
                  value={pw.newPassword}
                  onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))}
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">Confirm new password</label>
                <input
                  type="password"
                  value={pw.confirm}
                  onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))}
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={pwBusy}
              className="rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/15 active:scale-[0.98] disabled:opacity-60"
            >
              {pwBusy ? 'Updating…' : 'Update password'}
            </button>
          </form>
        </section>

        <p className="text-center text-xs text-zinc-600">
          Account security, devices, notifications, and appearance live in{' '}
          <span className="text-violet-400">Settings</span>.
        </p>
      </div>
    </div>
  );
}
