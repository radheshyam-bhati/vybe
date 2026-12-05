import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { settingsService } from '../services/settings.service.js';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const sections = [
  { id: 'profile', label: 'Profile', icon: '👤' },
  { id: 'appearance', label: 'Appearance', icon: '🎨' },
  { id: 'notifications', label: 'Notifications', icon: '🔔' },
  { id: 'security', label: 'Security', icon: '🔒' },
  { id: 'devices', label: 'Devices', icon: '💻' }
];

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);
  const [section, setSection] = useState('profile');
  const [loading, setLoading] = useState(true);

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Section nav */}
      <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-white/10 p-3 md:w-56 md:flex-col md:border-r md:border-b-0">
        {sections.map((s) => (
          <button
            key={s.id}
            onClick={() => setSection(s.id)}
            className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
              section === s.id ? 'bg-brand-600/20 text-white ring-1 ring-brand-500/40' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            }`}
          >
            <span>{s.icon}</span>
            <span>{s.label}</span>
          </button>
        ))}
      </aside>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-2xl">
          {section === 'profile' && <ProfileSection user={user} toast={toast} />}
          {section === 'appearance' && <AppearanceSection toast={toast} />}
          {section === 'notifications' && <NotificationsSection toast={toast} />}
          {section === 'security' && <SecuritySection toast={toast} />}
          {section === 'devices' && <DevicesSection toast={toast} />}
        </div>
      </div>
    </div>
  );
}

function SectionCard({ title, description, children }) {
  return (
    <section className="mb-5 rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      {description && <p className="mt-1 mb-4 text-xs text-zinc-500">{description}</p>}
      {!description && <div className="h-4" />}
      {children}
    </section>
  );
}

function ProfileSection({ user, toast }) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [statusMessage, setStatusMessage] = useState(user?.statusMessage || '');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await settingsService.updateProfile({
        displayName,
        statusMessage,
        avatarUrl: user?.avatarUrl
      });
      useAuthStore.setState({ user: { ...user, ...updated } });
      toast('Profile updated', 'success');
    } catch (e) {
      toast(e.message || 'Could not update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    try {
      const res = await settingsService.uploadAvatar(file);
      const url = res?.avatarUrl || (res?.data && res.data.avatarUrl);
      useAuthStore.setState({ user: { ...user, avatarUrl: url } });
      toast('Avatar updated', 'success');
    } catch (e) {
      toast(e.message || 'Could not upload avatar', 'error');
    }
  };

  return (
    <SectionCard title="Profile" description="How you appear to other people on Vybe.">
      <div className="mb-5 flex items-center gap-4">
        <button onClick={() => fileRef.current?.click()} title="Change avatar" className="group relative">
          <Avatar name={displayName} src={user?.avatarUrl} size={72} />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-lg opacity-0 transition-opacity group-hover:opacity-100">
            📷
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => uploadAvatar(e.target.files?.[0])}
        />
        <div>
          <p className="font-semibold text-white">{user?.displayName}</p>
          <p className="text-sm text-zinc-500">@{user?.username}</p>
        </div>
      </div>
      <div className="space-y-4">
        <Field label="Display name">
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
          />
        </Field>
        <Field label="Status message">
          <input
            value={statusMessage}
            onChange={(e) => setStatusMessage(e.target.value)}
            placeholder="What's on your mind?"
            className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-brand-500/60 focus:outline-none"
          />
        </Field>
        <Button onClick={save} loading={saving}>Save changes</Button>
      </div>
    </SectionCard>
  );
}

function AppearanceSection({ toast }) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    settingsService.getSettings().then(setSettings).catch(() => {});
  }, []);

  if (!settings) return <div className="flex justify-center py-10"><Spinner /></div>;

  const patch = async (payload) => {
    setSaving(true);
    try {
      const updated = await settingsService.updateSettings(payload);
      setSettings({ ...settings, ...updated });
      toast('Appearance saved', 'success');
    } catch (e) {
      toast(e.message || 'Could not save appearance', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionCard title="Theme" description="Choose how Vybe looks.">
        <div className="flex gap-2">
          {['dark', 'light', 'system'].map((t) => (
            <button
              key={t}
              onClick={() => patch({ theme: t })}
              className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors ${
                settings.theme === t ? 'bg-brand-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </SectionCard>
      <SectionCard title="Language">
        <div className="flex gap-2">
          {[
            { id: 'en', label: 'English' },
            { id: 'hi', label: 'हिन्दी' },
            { id: 'es', label: 'Español' }
          ].map((l) => (
            <button
              key={l.id}
              onClick={() => patch({ language: l.id })}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                settings.language === l.id ? 'bg-brand-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </SectionCard>
      <SectionCard title="Text size">
        <div className="flex gap-2">
          {['small', 'medium', 'large'].map((s) => (
            <button
              key={s}
              onClick={() => patch({ fontSize: s })}
              className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors ${
                settings.fontSize === s ? 'bg-brand-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </SectionCard>
      <SectionCard title="Chat density">
        <div className="flex gap-2">
          {['compact', 'comfortable', 'spacious'].map((d) => (
            <button
              key={d}
              onClick={() => patch({ chatDensity: d })}
              className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors ${
                settings.chatDensity === d ? 'bg-brand-600 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </SectionCard>
    </>
  );
}

function NotificationsSection({ toast }) {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    settingsService.getSettings().then(setSettings).catch(() => {});
  }, []);

  if (!settings) return <div className="flex justify-center py-10"><Spinner /></div>;

  const toggle = async (key) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    try {
      await settingsService.updateSettings(next);
    } catch (e) {
      setSettings(settings);
      toast(e.message || 'Could not update notifications', 'error');
    }
  };

  const rows = [
    ['notificationsEnabled', 'Enable notifications', 'Show alerts for new messages and calls'],
    ['soundEnabled', 'Sounds', 'Play sounds for messages and calls'],
    ['messagePreview', 'Message previews', 'Show message text in notifications'],
    ['readReceipts', 'Read receipts', 'Let others see when you have read their messages'],
    ['showOnlineStatus', 'Online status', 'Show when you are online'],
    ['showLastSeen', 'Last seen', 'Show when you were last active']
  ];

  return (
    <SectionCard title="Notifications & privacy" description="Control what Vybe shows you and others.">
      <div className="space-y-1">
        {rows.map(([key, label, desc]) => (
          <div key={key} className="flex items-center justify-between gap-4 rounded-xl px-2 py-3 hover:bg-white/5">
            <div>
              <p className="text-sm font-medium text-zinc-100">{label}</p>
              <p className="text-xs text-zinc-500">{desc}</p>
            </div>
            <button
              onClick={() => toggle(key)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${settings[key] ? 'bg-brand-600' : 'bg-white/15'}`}
              role="switch"
              aria-checked={settings[key]}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${settings[key] ? 'left-[22px]' : 'left-0.5'}`}
              />
            </button>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function SecuritySection({ toast }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [changing, setChanging] = useState(false);
  const [mfa, setMfa] = useState(null); // { enabled, secret?, qrCodeUrl? }
  const [mfaCode, setMfaCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]);

  useEffect(() => {
    settingsService.mfaStatus().then(setMfa).catch(() => setMfa({ enabled: false }));
  }, []);

  const changePassword = async () => {
    if (next !== confirm) {
      toast('New passwords do not match', 'error');
      return;
    }
    setChanging(true);
    try {
      await settingsService.changePassword(current, next);
      toast('Password changed', 'success');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (e) {
      toast(e.message || 'Could not change password', 'error');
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
      toast(e.message || 'Could not set up MFA', 'error');
    }
  };

  const enableMfa = async () => {
    try {
      await settingsService.mfaEnable(mfaCode);
      setMfa({ ...mfa, enabled: true, secret: null });
      const codes = await settingsService.mfaBackupCodes(mfaCode);
      if (codes?.codes) setBackupCodes(codes.codes);
      toast('Two-factor authentication enabled', 'success');
    } catch (e) {
      toast(e.message || 'Invalid code', 'error');
    }
  };

  const disableMfa = async () => {
    try {
      await settingsService.mfaDisable(mfaCode);
      setMfa({ ...mfa, enabled: false });
      toast('Two-factor authentication disabled', 'success');
    } catch (e) {
      toast(e.message || 'Invalid code', 'error');
    }
  };

  return (
    <>
      <SectionCard title="Change password">
        <div className="space-y-4">
          <Field label="Current password">
            <input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
            />
          </Field>
          <Field label="New password">
            <input
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
            />
          </Field>
          <Field label="Confirm new password">
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
            />
          </Field>
          <Button onClick={changePassword} loading={changing} variant="secondary">
            Change password
          </Button>
        </div>
      </SectionCard>

      <SectionCard
        title="Two-factor authentication"
        description="Add an extra layer of security with an authenticator app."
      >
        {mfa === null ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : mfa.enabled ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-400">✓ Two-factor authentication is enabled.</p>
            {backupCodes.length > 0 && (
              <div className="rounded-xl bg-white/5 p-4">
                <p className="mb-2 text-xs font-semibold text-zinc-300">Backup codes — store these safely:</p>
                <div className="grid grid-cols-2 gap-1 font-mono text-xs text-zinc-200">
                  {backupCodes.map((c) => <span key={c}>{c}</span>)}
                </div>
              </div>
            )}
            <div className="flex items-end gap-2">
              <Field label="Authenticator code to disable">
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
                />
              </Field>
              <Button variant="secondary" onClick={disableMfa}>Disable</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {mfa.secret && (
              <div className="rounded-xl bg-white/5 p-4">
                <p className="mb-2 text-xs text-zinc-400">Scan with your authenticator app, then enter the code:</p>
                {mfa.otpauthUrl && (
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(mfa.otpauthUrl)}`}
                    alt="MFA QR code"
                    className="mx-auto mb-3 rounded-lg"
                  />
                )}
                <p className="text-center font-mono text-xs text-zinc-400">Secret: {mfa.secret}</p>
              </div>
            )}
            <div className="flex items-end gap-2">
              <Field label="Authenticator code">
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-zinc-100 focus:border-brand-500/60 focus:outline-none"
                />
              </Field>
              {mfa.secret ? (
                <Button onClick={enableMfa}>Enable</Button>
              ) : (
                <Button variant="secondary" onClick={setupMfa}>Set up</Button>
              )}
            </div>
          </div>
        )}
      </SectionCard>
    </>
  );
}

function DevicesSection({ toast }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const list = await settingsService.devices();
      setDevices(Array.isArray(list) ? list : []);
    } catch {
      setDevices([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (id) => {
    try {
      await settingsService.removeDevice(id);
      toast('Device removed', 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not remove device', 'error');
    }
  };

  return (
    <SectionCard title="Devices" description="Devices signed in to your account.">
      {loading ? (
        <div className="flex justify-center py-6"><Spinner /></div>
      ) : devices.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">No devices registered.</p>
      ) : (
        <div className="space-y-2">
          {devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-4 py-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-lg">💻</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-100">
                  {d.deviceName || d.browserName || 'Unknown device'}
                </p>
                <p className="truncate text-xs text-zinc-500">
                  {d.browserName || ''} {d.browserVersion || ''} · {d.operatingSystem || ''}
                  {d.lastSeen ? ` · last seen ${new Date(d.lastSeen).toLocaleDateString()}` : ''}
                </p>
              </div>
              {d.isCurrent ? (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-300">This device</span>
              ) : (
                <button
                  onClick={() => remove(d.id)}
                  className="shrink-0 rounded-lg bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-300 transition-colors hover:bg-red-500/25"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-zinc-400">{label}</span>
      {children}
    </label>
  );
}
