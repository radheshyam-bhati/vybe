import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  Check,
  Eye,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User as UserIcon,
  UserX
} from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useThemeStore } from '../store/themeStore.js';
import { useUiStore } from '../store/uiStore.js';
import { useFriendStore } from '../store/friendStore.js';
import settingsService from '../services/settings.service.js';
import { passkeyService, isPasskeySupported } from '../services/webauthn.service.js';
import { friendService } from '../services/friend.service.js';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const inputCls =
  'w-full rounded-lg border border-border bg-input px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand-500 focus:ring-1 focus:ring-ring focus:outline-none';
const labelCls = 'block text-xs font-semibold tracking-wide text-muted-foreground uppercase';

function SettingsCard({ icon: Icon, title, subtitle, badge, actions, children, className = '' }) {
  return (
    <section className={`flex flex-col rounded-2xl border border-border bg-card shadow-sm ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-4">
        <div className="flex items-start gap-3">
          {Icon && (
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500">
              <Icon size={18} />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-sm font-bold text-foreground">{title}</h2>
              {badge}
            </div>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {actions}
      </div>
      <div className="flex-1 space-y-5 p-6">{children}</div>
    </section>
  );
}

function ToggleSwitch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      onClick={onChange}
      disabled={disabled}
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-brand-600' : 'bg-muted'
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);
  const hydrateFromSettings = useThemeStore((s) => s.hydrateFromSettings);

  const [profile, setProfile] = useState(user);
  const [settings, setSettings] = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(true);

  const loadAll = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const [meData, settingsData] = await Promise.all([
        settingsService.me().catch(() => user),
        settingsService.getSettings()
      ]);
      if (meData) {
        setProfile(meData);
        useAuthStore.setState({ user: { ...user, ...meData } });
      }
      if (settingsData) {
        setSettings(settingsData);
        hydrateFromSettings(settingsData);
      }
    } catch {
      toast('Could not load settings', 'error');
    } finally {
      setLoadingSettings(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Optimistic patch with safe rollback on error
  const patchSettings = useCallback(async (patch, successMessage) => {
    const prev = settings;
    const optimistic = { ...(prev || {}), ...patch };
    setSettings(optimistic);
    hydrateFromSettings(optimistic);

    try {
      const saved = await settingsService.updateSettings(patch);
      const merged = saved && typeof saved === 'object' && saved.id ? saved : optimistic;
      setSettings(merged);
      hydrateFromSettings(merged);
      if (successMessage) toast(successMessage, 'success');
      return merged;
    } catch (e) {
      setSettings(prev);
      if (prev) hydrateFromSettings(prev);
      toast(e.message || 'Could not save setting', 'error');
      return null;
    }
  }, [settings, hydrateFromSettings, toast]);

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Page Header — Full Width */}
      <header className="shrink-0 border-b border-border bg-card/60 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2.5 font-heading text-lg font-bold tracking-tight text-foreground">
              <ShieldCheck size={20} className="text-brand-500" />
              User Settings &amp; Security
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage your profile, appearance, privacy, notifications, and active sessions.
            </p>
          </div>
          {profile?.username && (
            <span className="rounded-full border border-border bg-secondary px-3 py-1 font-mono text-xs text-muted-foreground">
              @{profile.username}
            </span>
          )}
        </div>
      </header>

      {/* Main Responsive Content Grid */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Row 1: Profile (Left) + Appearance (Right) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ProfileCard
              user={profile || user}
              onUpdated={(u) => {
                setProfile((p) => ({ ...p, ...u }));
                useAuthStore.setState({ user: { ...(profile || user), ...u } });
              }}
              toast={toast}
            />
            <AppearanceCard
              settings={settings}
              loading={loadingSettings}
              onPatch={patchSettings}
            />
          </div>

          {/* Row 2: Privacy (Left) + Notifications (Right) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <PrivacyCard
              settings={settings}
              loading={loadingSettings}
              onPatch={patchSettings}
              toast={toast}
            />
            <NotificationsCard
              settings={settings}
              loading={loadingSettings}
              onPatch={patchSettings}
              toast={toast}
            />
          </div>

          {/* Row 3: Security (Full Width) */}
          <SecurityCard user={profile || user} toast={toast} />

          {/* Row 4: Active Sessions & Devices (Full Width) */}
          <SessionsCard toast={toast} />

          {/* Row 5: Account Management (Full Width) */}
          <AccountCard user={profile || user} toast={toast} />
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. Public Profile Card
 * ========================================================================== */
function ProfileCard({ user, onUpdated, toast }) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [statusMessage, setStatusMessage] = useState(user?.statusMessage || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    setStatusMessage(user?.statusMessage || '');
    setBio(user?.bio || '');
  }, [user?.id, user?.displayName, user?.statusMessage, user?.bio]);

  const isDirty =
    displayName !== (user?.displayName || '') ||
    statusMessage !== (user?.statusMessage || '') ||
    bio !== (user?.bio || '');

  const save = async (e) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      toast('Display name must be at least 2 characters', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await settingsService.updateProfile({
        displayName: displayName.trim(),
        statusMessage: statusMessage.trim(),
        bio: bio.trim(),
        avatarUrl: user?.avatarUrl
      });
      onUpdated(updated);
      toast('Profile saved', 'success');
    } catch (err) {
      toast(err.message || 'Could not update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('Avatar must be 5 MB or smaller', 'error');
      return;
    }
    setUploading(true);
    try {
      const res = await settingsService.uploadAvatar(file);
      const url = res?.avatarUrl || res?.data?.avatarUrl;
      if (url) onUpdated({ avatarUrl: url });
      toast('Avatar updated', 'success');
    } catch (err) {
      toast(err.message || 'Could not upload avatar', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <SettingsCard
      icon={UserIcon}
      title="Public Profile"
      subtitle="Customize how you appear to contacts in chats and calls."
      badge={
        isDirty && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
            Unsaved
          </span>
        )
      }
    >
      <form onSubmit={save} className="space-y-5">
        <div className="flex items-center gap-5">
          <div className="group relative shrink-0">
            <Avatar
              name={displayName || user?.displayName}
              src={user?.avatarUrl}
              size={76}
              className="border-2 border-border"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full bg-black/55 opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-70"
              title="Upload new avatar"
            >
              {uploading ? <Spinner size="sm" /> : <Camera size={20} className="text-white" />}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => uploadAvatar(e.target.files?.[0])}
            />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-foreground">Profile Photo</h3>
            <p className="text-xs text-muted-foreground">
              JPEG, PNG, WebP, or GIF up to 5 MB.
            </p>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="cursor-pointer text-xs font-semibold text-brand-500 hover:underline disabled:opacity-50"
            >
              {uploading ? 'Uploading…' : 'Change photo'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className={labelCls}>Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={100}
              required
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className={labelCls}>Username</label>
            <input
              value={user?.username || ''}
              disabled
              className={`${inputCls} cursor-not-allowed opacity-60`}
              title="Username cannot be changed"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className={labelCls}>Status Message</label>
          <input
            value={statusMessage}
            onChange={(e) => setStatusMessage(e.target.value)}
            maxLength={200}
            placeholder="Available for calls…"
            className={inputCls}
          />
        </div>

        <div className="space-y-1.5">
          <label className={labelCls}>Bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={500}
            placeholder="Tell people a little about yourself…"
            className={`${inputCls} resize-none`}
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button type="submit" loading={saving} disabled={!isDirty || saving}>
            <Check size={14} /> Save Profile
          </Button>
        </div>
      </form>
    </SettingsCard>
  );
}

/* ============================================================================
 * 2. Appearance Card (Dark / Light / System + Language + Text Size + Density)
 * ========================================================================== */
function AppearanceCard({ settings, loading, onPatch }) {
  const theme = useThemeStore((s) => s.theme);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const fontSize = useThemeStore((s) => s.fontSize);
  const chatDensity = useThemeStore((s) => s.chatDensity);

  const themes = [
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'system', label: 'System', icon: Monitor }
  ];

  const currentTheme = settings?.theme || theme;
  const currentLang = settings?.language || 'en';
  const currentFont = settings?.fontSize || fontSize;
  const currentDensity = settings?.chatDensity || chatDensity;

  return (
    <SettingsCard
      icon={Palette}
      title="Appearance"
      subtitle={`Active theme: ${resolvedTheme === 'dark' ? 'Dark' : 'Light'}${currentTheme === 'system' ? ' (System)' : ''}`}
    >
      {loading && !settings ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="space-y-5">
          {/* Theme */}
          <div className="space-y-2">
            <label className={labelCls}>Theme</label>
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-secondary p-1">
              {themes.map(({ id, label, icon: TIcon }) => {
                const active = currentTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onPatch({ theme: id }, `Theme set to ${label}`)}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    <TIcon size={14} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language */}
          <div className="space-y-2">
            <label className={labelCls}>Language</label>
            <select
              value={currentLang}
              onChange={(e) => onPatch({ language: e.target.value }, 'Language updated')}
              className={inputCls}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="es">Español (Spanish)</option>
            </select>
          </div>

          {/* Text Size */}
          <div className="space-y-2">
            <label className={labelCls}>Text Size</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'small', label: 'Small (14px)' },
                { id: 'medium', label: 'Medium (16px)' },
                { id: 'large', label: 'Large (18px)' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPatch({ fontSize: opt.id }, 'Text size updated')}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    currentFont === opt.id
                      ? 'border-brand-500 bg-brand-500/10 text-brand-500'
                      : 'border-border bg-secondary text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interface Density */}
          <div className="space-y-2">
            <label className={labelCls}>Interface Density</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'compact', label: 'Compact' },
                { id: 'comfortable', label: 'Comfortable' },
                { id: 'spacious', label: 'Spacious' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPatch({ chatDensity: opt.id }, 'Density updated')}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    currentDensity === opt.id
                      ? 'border-brand-500 bg-brand-500/10 text-brand-500'
                      : 'border-border bg-secondary text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}

/* ============================================================================
 * 3. Privacy Card + Blocked Users
 * ========================================================================== */
function PrivacyCard({ settings, loading, onPatch, toast }) {
  const blocked = useFriendStore((s) => s.blocked);
  const loadBlocked = useFriendStore((s) => s.load);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    loadBlocked();
  }, [loadBlocked]);

  const unblock = async (userId) => {
    setBusyId(userId);
    try {
      await friendService.unblock(userId);
      toast('User unblocked', 'success');
      loadBlocked();
    } catch (e) {
      toast(e.message || 'Could not unblock user', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const privacyRows = [
    ['showOnlineStatus', 'Online status', 'Show others when you are active'],
    ['showLastSeen', 'Last seen', 'Show when you were last online'],
    ['readReceipts', 'Read receipts', 'Let others see when you read their messages'],
    ['typingIndicator', 'Typing indicator', 'Show when you are typing a message']
  ];

  const blockedList = Array.isArray(blocked) ? blocked : [];

  return (
    <SettingsCard
      icon={Eye}
      title="Privacy"
      subtitle="Control who can find you and what activity is shared."
    >
      {loading && !settings ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Profile Visibility &amp; Search</label>
            <select
              value={settings?.profileVisibility || 'everyone'}
              onChange={(e) => onPatch({ profileVisibility: e.target.value }, 'Profile visibility updated')}
              className={inputCls}
            >
              <option value="everyone">Everyone (Discoverable in search)</option>
              <option value="contacts">Contacts only</option>
              <option value="nobody">Hidden (Nobody can search you)</option>
            </select>
          </div>

          <div className="divide-y divide-border">
            {privacyRows.map(([key, label, desc]) => (
              <div key={key} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
                <ToggleSwitch
                  checked={!!settings?.[key]}
                  label={label}
                  onChange={() => onPatch({ [key]: !settings?.[key] })}
                />
              </div>
            ))}
          </div>

          <div className="border-t border-border pt-4">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <UserX size={14} className="text-muted-foreground" />
              Blocked Users ({blockedList.length})
            </h3>
            {blockedList.length === 0 ? (
              <p className="text-xs text-muted-foreground">You haven't blocked anyone.</p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {blockedList.map((b) => {
                  const u = b.blocked || b;
                  const name = u.displayName || u.username || 'User';
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/50 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={name} src={u.avatarUrl} size={28} />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">{name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">@{u.username || 'user'}</p>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        disabled={busyId === u.id}
                        onClick={() => unblock(u.id)}
                        className="px-2.5 py-1 text-xs"
                      >
                        {busyId === u.id ? '…' : 'Unblock'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </SettingsCard>
  );
}

/* ============================================================================
 * 4. Notifications Card
 * ========================================================================== */
function NotificationsCard({ settings, loading, onPatch, toast }) {
  const rows = [
    ['notificationsEnabled', 'Enable notifications', 'Master switch for alerts across Vybe'],
    ['messagePreview', 'Message notifications & previews', 'Show message text in alerts'],
    ['callNotifications', 'Call notifications', 'Ring and alert on incoming voice/video calls'],
    ['emailNotifications', 'Email notifications', 'Receive security alerts and meeting invites by email'],
    ['soundEnabled', 'Notification sounds', 'Play chimes for incoming messages and calls']
  ];

  return (
    <SettingsCard
      icon={Bell}
      title="Notifications"
      subtitle="Choose how and when Vybe alerts you."
    >
      {loading && !settings ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="space-y-4">
          <PushRow toast={toast} />
          <div className="divide-y divide-border">
            {rows.map(([key, label, desc]) => (
              <div key={key} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
                <ToggleSwitch
                  checked={!!settings?.[key]}
                  label={label}
                  onChange={() => onPatch({ [key]: !settings?.[key] })}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </SettingsCard>
  );
}

/* ============================================================================
 * 5. Security Card (Password, TOTP 2FA, Passkeys)
 * ========================================================================== */
function SecurityCard({ user, toast }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [changing, setChanging] = useState(false);

  const [mfa, setMfa] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]);

  const [passkeys, setPasskeys] = useState(null);
  const [registering, setRegistering] = useState(false);
  const supported = isPasskeySupported();

  const loadPasskeys = useCallback(() => {
    passkeyService.listPasskeys()
      .then((data) => setPasskeys(Array.isArray(data) ? data : []))
      .catch(() => setPasskeys([]));
  }, []);

  useEffect(() => {
    settingsService.mfaStatus().then(setMfa).catch(() => setMfa({ enabled: false }));
    loadPasskeys();
  }, [loadPasskeys]);

  const changePassword = async (e) => {
    e.preventDefault();
    if (next.length < 12) {
      toast('New password must be at least 12 characters', 'error');
      return;
    }
    if (next !== confirm) {
      toast('New passwords do not match', 'error');
      return;
    }
    setChanging(true);
    try {
      await settingsService.changePassword(current, next);
      toast('Password updated — please sign in again on other devices', 'success');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      toast(err.message || 'Could not change password', 'error');
    } finally {
      setChanging(false);
    }
  };

  const setupMfa = async () => {
    try {
      const data = await settingsService.mfaSetup();
      setMfa({ ...mfa, enabled: false, secret: data?.secret, otpauthUrl: data?.otpauthUrl });
      toast('Scan the QR code with your authenticator app', 'info');
    } catch (e) {
      toast(e.message || 'Could not set up 2FA', 'error');
    }
  };

  const enableMfa = async () => {
    try {
      await settingsService.mfaEnable(mfaCode);
      setMfa({ ...mfa, enabled: true, secret: null });
      const codes = await settingsService.mfaBackupCodes(mfaCode).catch(() => null);
      if (codes?.codes) setBackupCodes(codes.codes);
      setMfaCode('');
      toast('Two-factor authentication enabled', 'success');
    } catch (e) {
      toast(e.message || 'Invalid verification code', 'error');
    }
  };

  const disableMfa = async () => {
    try {
      await settingsService.mfaDisable(mfaCode);
      setMfa({ ...mfa, enabled: false });
      setMfaCode('');
      toast('Two-factor authentication disabled', 'success');
    } catch (e) {
      toast(e.message || 'Invalid verification code', 'error');
    }
  };

  const registerPasskey = async () => {
    setRegistering(true);
    try {
      await passkeyService.registerPasskey();
      toast('Passkey registered', 'success');
      loadPasskeys();
    } catch (e) {
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
        toast(e.message || 'Could not register passkey', 'error');
      }
    } finally {
      setRegistering(false);
    }
  };

  const removePasskey = async (id) => {
    try {
      await passkeyService.deletePasskey(id);
      toast('Passkey removed', 'success');
      loadPasskeys();
    } catch (e) {
      toast(e.message || 'Could not remove passkey', 'error');
    }
  };

  const isOAuthOnly = user?.provider && user.provider !== 'local';

  return (
    <SettingsCard
      icon={Lock}
      title="Security & Authentication"
      subtitle="Protect your account with a strong password, 2FA, and biometric passkeys."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Left: Password */}
        <form onSubmit={changePassword} className="space-y-4">
          <div>
            <h3 className="text-xs font-bold text-foreground">Change Password</h3>
            <p className="text-xs text-muted-foreground">
              {isOAuthOnly
                ? `Signed in with ${user.provider}. Password changes apply to local accounts.`
                : 'Use at least 12 characters with uppercase, lowercase, number, and symbol.'}
            </p>
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className={labelCls}>Current Password</label>
              <input
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                disabled={isOAuthOnly}
                required={!isOAuthOnly}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className={labelCls}>New Password</label>
                <input
                  type="password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  disabled={isOAuthOnly}
                  required={!isOAuthOnly}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className={labelCls}>Confirm New Password</label>
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  disabled={isOAuthOnly}
                  required={!isOAuthOnly}
                  className={inputCls}
                />
              </div>
            </div>
          </div>
          <Button type="submit" variant="secondary" loading={changing} disabled={isOAuthOnly}>
            Update Password
          </Button>
        </form>

        {/* Right: 2FA + Passkeys */}
        <div className="space-y-6 lg:border-l lg:border-border lg:pl-8">
          {/* TOTP 2FA */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-foreground">Two-Factor Authentication (TOTP)</h3>
                  {mfa?.enabled && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                      Enabled
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Authenticator app codes (Google Authenticator, 1Password).
                </p>
              </div>
            </div>

            {mfa === null ? (
              <div className="flex justify-center py-3"><Spinner /></div>
            ) : mfa.enabled ? (
              <div className="space-y-3">
                {backupCodes.length > 0 && (
                  <div className="rounded-lg border border-border bg-secondary p-3">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <KeyRound size={13} className="text-brand-500" /> Save these backup codes:
                    </p>
                    <div className="grid grid-cols-2 gap-1 font-mono text-xs text-foreground">
                      {backupCodes.map((c) => <span key={c}>{c}</span>)}
                    </div>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <div className="flex-1 space-y-1">
                    <label className={labelCls}>Code to disable</label>
                    <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="123456" className={inputCls} />
                  </div>
                  <Button variant="secondary" onClick={disableMfa}>Disable 2FA</Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {mfa.secret && (
                  <div className="rounded-lg border border-border bg-secondary p-3 text-center">
                    {mfa.otpauthUrl && (
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=144x144&data=${encodeURIComponent(mfa.otpauthUrl)}`}
                        alt="2FA QR Code"
                        className="mx-auto mb-2 rounded-lg bg-white p-1"
                      />
                    )}
                    <p className="font-mono text-xs text-muted-foreground">Secret: {mfa.secret}</p>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  {mfa.secret ? (
                    <>
                      <div className="flex-1 space-y-1">
                        <label className={labelCls}>6-digit code</label>
                        <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="123456" className={inputCls} />
                      </div>
                      <Button onClick={enableMfa}>Enable 2FA</Button>
                    </>
                  ) : (
                    <Button variant="secondary" onClick={setupMfa}>Set up 2FA</Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Passkeys */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Fingerprint size={14} className="text-brand-500" /> Passkeys
                </h3>
                <p className="text-xs text-muted-foreground">
                  Sign in with Face ID, Touch ID, or hardware keys.
                </p>
              </div>
              {supported && (
                <Button variant="secondary" onClick={registerPasskey} loading={registering}>
                  Add passkey
                </Button>
              )}
            </div>

            {!supported ? (
              <p className="text-xs text-muted-foreground">Passkeys are not supported in this browser.</p>
            ) : passkeys === null ? (
              <div className="flex justify-center py-2"><Spinner /></div>
            ) : passkeys.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                No passkeys registered yet.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {passkeys.map((p) => (
                  <li key={p.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <p className="text-xs font-semibold text-foreground">{p.nickname || 'Passkey'}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {p.transports ? p.transports.split(',').join(' · ') : 'platform'}
                        {p.lastUsedAt ? ` · used ${new Date(p.lastUsedAt).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePasskey(p.id)}
                      className="cursor-pointer rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      title="Remove passkey"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}

/* ============================================================================
 * 6. Active Sessions & Devices Card
 * ========================================================================== */
function SessionsCard({ toast }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revokingAll, setRevokingAll] = useState(false);
  const [renameId, setRenameId] = useState(null);
  const [renameVal, setRenameVal] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await settingsService.devices();
      setDevices(Array.isArray(list) ? list : []);
    } catch {
      setDevices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rename = async (id) => {
    const name = renameVal.trim();
    if (!name) return;
    try {
      await settingsService.updateDevice(id, { deviceName: name });
      toast('Device renamed', 'success');
      setRenameId(null);
      load();
    } catch (e) {
      toast(e.message || 'Could not rename device', 'error');
    }
  };

  const remove = async (id) => {
    try {
      await settingsService.removeDevice(id);
      toast('Session revoked', 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not revoke session', 'error');
    }
  };

  const revokeOthers = async () => {
    setRevokingAll(true);
    try {
      const res = await settingsService.revokeOtherDevices();
      toast(`Logged out from ${res?.revokedCount ?? 'other'} device(s)`, 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not log out other devices', 'error');
    } finally {
      setRevokingAll(false);
    }
  };

  const hasOtherDevices = devices.some((d) => !d.isCurrent);

  return (
    <SettingsCard
      icon={Monitor}
      title="Active Sessions & Devices"
      subtitle="Review logged-in browsers and revoke any unfamiliar session."
      actions={
        hasOtherDevices && (
          <Button variant="secondary" loading={revokingAll} onClick={revokeOthers}>
            <LogOut size={14} /> Log out all other devices
          </Button>
        )
      }
    >
      {loading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : devices.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No active devices found.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {devices.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/50 p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                  {/mobile|android|iphone/i.test(d.browserName || d.operatingSystem || '') ? (
                    <Smartphone size={18} className="text-muted-foreground" />
                  ) : (
                    <Monitor size={18} className="text-brand-500" />
                  )}
                </div>
                <div className="min-w-0">
                  {renameId === d.id ? (
                    <form
                      onSubmit={(e) => { e.preventDefault(); rename(d.id); }}
                      className="flex items-center gap-2"
                    >
                      <input
                        autoFocus
                        value={renameVal}
                        onChange={(e) => setRenameVal(e.target.value)}
                        className="h-7 w-36 rounded border border-border bg-input px-2 text-xs text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                      />
                      <button type="submit" className="cursor-pointer text-xs font-semibold text-brand-500 hover:underline">Save</button>
                      <button type="button" onClick={() => setRenameId(null)} className="cursor-pointer text-xs text-muted-foreground hover:underline">Cancel</button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {d.deviceName || d.browserName || 'Unknown device'}
                      </p>
                      {d.isCurrent && (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                          Current
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => { setRenameId(d.id); setRenameVal(d.deviceName || ''); }}
                        className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground"
                        title="Rename device"
                      >
                        <Pencil size={12} />
                      </button>
                    </div>
                  )}
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {d.browserName || 'Browser'} · {d.operatingSystem || 'OS'}
                    {d.lastSeen ? ` · ${new Date(d.lastSeen).toLocaleDateString()}` : ''}
                  </p>
                </div>
              </div>

              {!d.isCurrent && (
                <button
                  type="button"
                  onClick={() => remove(d.id)}
                  className="shrink-0 cursor-pointer rounded-lg border border-destructive/30 px-2.5 py-1 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

/* ============================================================================
 * 7. Account Management Card
 * ========================================================================== */
function AccountCard({ user, toast }) {
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isOAuthOnly = user?.provider && user.provider !== 'local';

  const handleDelete = async (e) => {
    e.preventDefault();
    setDeleting(true);
    try {
      await settingsService.deleteAccount(confirmation);
      toast('Account deleted', 'info');
      useAuthStore.setState({ user: null, status: 'guest', mfa: null });
      navigate('/login');
    } catch (err) {
      toast(err.message || 'Could not delete account', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SettingsCard
      icon={ShieldAlert}
      title="Account Management"
      subtitle="Account details, connected sign-in method, and account deletion."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-secondary/50 p-4">
          <p className={labelCls}>Email Address</p>
          <p className="mt-1 truncate text-xs font-semibold text-foreground">{user?.email || '—'}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {user?.emailVerified ? 'Verified' : 'Pending verification'}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-secondary/50 p-4">
          <p className={labelCls}>Connected Sign-In</p>
          <p className="mt-1 text-xs font-semibold capitalize text-foreground">
            {user?.provider === 'google' ? 'Google Account' : 'Email & Password'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {user?.mfaEnabled ? '2FA protected' : 'Standard protection'}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-secondary/50 p-4">
          <p className={labelCls}>Member Since</p>
          <p className="mt-1 text-xs font-semibold text-foreground">
            {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">End-to-end encrypted profile</p>
        </div>
      </div>

      <div className="border-t border-border pt-4">
        {!confirmOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-destructive">Delete Account</h3>
              <p className="text-xs text-muted-foreground">
                Deactivates your account and revokes all active sessions immediately.
              </p>
            </div>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              <Trash2 size={14} /> Delete Account
            </Button>
          </div>
        ) : (
          <form onSubmit={handleDelete} className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-xs font-semibold text-foreground">
              {isOAuthOnly
                ? 'Type DELETE below to confirm permanent account deactivation:'
                : 'Enter your current password to confirm account deactivation:'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type={isOAuthOnly ? 'text' : 'password'}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={isOAuthOnly ? 'DELETE' : 'Current password'}
                required
                className={`${inputCls} max-w-xs`}
              />
              <Button type="submit" variant="danger" loading={deleting}>
                Confirm Delete
              </Button>
              <Button type="button" variant="secondary" onClick={() => { setConfirmOpen(false); setConfirmation(''); }}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </SettingsCard>
  );
}

/* ============================================================================
 * Push Notifications Row
 * ========================================================================== */
function PushRow({ toast }) {
  const [state, setState] = useState('unknown');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { isSubscribed, getNotificationPermission } = await import('../services/pushNotifications.js');
        const perm = getNotificationPermission();
        const sub = await isSubscribed().catch(() => false);
        if (!alive) return;
        if (perm === 'denied') setState('off');
        else if (sub) setState('on');
        else setState(perm === 'granted' ? 'off' : 'unknown');
      } catch {
        if (alive) setState('unsupported');
      }
    })();
    return () => { alive = false; };
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const push = await import('../services/pushNotifications.js');
      const perm = await push.requestNotificationPermission();
      if (perm !== 'granted') {
        toast('Notification permission was not granted', 'error');
        setState('off');
        return;
      }
      const res = await push.subscribeToPush();
      if (res?.error) throw new Error(res.error);
      setState('on');
      toast('Desktop push notifications enabled', 'success');
    } catch (e) {
      toast(e.message || 'Could not enable push notifications', 'error');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const push = await import('../services/pushNotifications.js');
      await push.unsubscribeFromPush();
      setState('off');
      toast('Desktop push notifications disabled', 'success');
    } catch (e) {
      toast(e.message || 'Could not disable', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-secondary/50 px-4 py-3">
      <div>
        <p className="text-xs font-semibold text-foreground">Desktop Push Notifications</p>
        <p className="text-xs text-muted-foreground">
          {state === 'on'
            ? 'Active for calls and messages while Vybe is closed.'
            : state === 'unsupported'
              ? 'Not supported in this browser.'
              : 'Allow browser alerts when Vybe is in the background.'}
        </p>
      </div>
      {state === 'unsupported' ? (
        <span className="shrink-0 text-xs text-muted-foreground">N/A</span>
      ) : state === 'on' ? (
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const push = await import('../services/pushNotifications.js');
                const res = await push.sendTestPush();
                if (res?.success === false) throw new Error(res.error || 'Test failed');
                toast('Test notification sent', 'success');
              } catch (e) {
                toast(e.message || 'Could not send test notification', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="px-2.5 py-1 text-xs"
          >
            {busy ? '…' : 'Test'}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={disable} className="px-2.5 py-1 text-xs">
            {busy ? '…' : 'Disable'}
          </Button>
        </div>
      ) : (
        <Button onClick={enable} disabled={busy} className="px-3 py-1.5 text-xs">
          {busy ? '…' : 'Enable'}
        </Button>
      )}
    </div>
  );
}
