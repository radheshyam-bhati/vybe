import { useEffect, useRef, useState } from 'react';
import { Camera, Link2, Share2 } from 'lucide-react';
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

  const profileLink = () => `${window.location.origin}/u/${user.username}`;

  async function copyProfileLink() {
    try {
      await navigator.clipboard.writeText(profileLink());
      toast('Profile link copied', 'success');
    } catch {
      toast('Could not copy link', 'error');
    }
  }

  async function shareProfile() {
    const link = profileLink();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${user.displayName || user.username} on Vybe`,
          text: `Chat with ${user.displayName || user.username} on Vybe`,
          url: link
        });
        return;
      } catch {
        /* cancelled — fall through to copy */
      }
    }
    copyProfileLink();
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
        <div className="h-32 w-full bg-gradient-to-r from-secondary via-accent/60 to-secondary" />
        <div className="px-6 pb-6">
          <div className="flex flex-wrap items-end gap-4">
            <div className="relative -mt-14">
              <Avatar name={user.displayName} src={user.avatarUrl} size={104} className="ring-4 ring-background" />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                title="Change avatar"
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-accent text-sm text-foreground shadow-lg transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickAvatar} />
            </div>
            <div className="pb-1">
              <h1 className="text-xl font-bold text-foreground">{user.displayName || user.username}</h1>
              <p className="text-sm text-muted-foreground">
                @{user.username} · {user.email}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={shareProfile}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Share profile
                </button>
                <button
                  onClick={copyProfileLink}
                  className="rounded-md border border-border bg-accent px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800"
                >
                  Copy link
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-6 pb-10">
        {/* Profile form */}
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="mb-4 text-base font-semibold text-foreground">Profile information</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Display name</label>
              <input
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                maxLength={50}
                className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none transition focus:ring-1 focus:ring-ring"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Status message</label>
              <input
                value={form.statusMessage}
                onChange={(e) => setForm((f) => ({ ...f, statusMessage: e.target.value }))}
                maxLength={140}
                placeholder="What's on your mind?"
                className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none transition focus:ring-1 focus:ring-ring"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </section>

        {/* Password */}
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="mb-4 text-base font-semibold text-foreground">Change password</h2>
          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Current password</label>
              <input
                type="password"
                value={pw.currentPassword}
                onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))}
                autoComplete="current-password"
                className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none transition focus:ring-1 focus:ring-ring"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">New password</label>
                <input
                  type="password"
                  value={pw.newPassword}
                  onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none transition focus:ring-1 focus:ring-ring"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Confirm new password</label>
                <input
                  type="password"
                  value={pw.confirm}
                  onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground outline-none transition focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={pwBusy}
              className="rounded-xl bg-destructive px-5 py-2.5 text-sm font-semibold text-destructive-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
            >
              {pwBusy ? 'Updating…' : 'Update password'}
            </button>
          </form>
        </section>

        <p className="text-center text-xs text-muted-foreground">
          Account security, devices, notifications, and appearance live in{' '}
          <span className="text-primary">Settings</span>.
        </p>
      </div>
    </div>
  );
}
