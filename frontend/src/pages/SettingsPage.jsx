import { useEffect, useRef, useState } from 'react';
import { Camera, Monitor, Smartphone, ShieldCheck, KeyRound, Fingerprint, Trash2, Pencil } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import settingsService from '../services/settings.service.js';
import { passkeyService, isPasskeySupported } from '../services/webauthn.service.js';
import { friendService } from '../services/friend.service.js';
import { useFriendStore } from '../store/friendStore.js';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const inputCls =
  'w-full rounded-md border border-border bg-input px-3 py-2 text-xs text-foreground transition-all focus:ring-1 focus:ring-ring focus:outline-none';
const labelCls = 'text-[11px] font-bold tracking-wider text-muted-foreground uppercase';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-8">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground">
            <ShieldCheck size={18} className="text-primary" />
            User Settings &amp; Security
          </h1>
          <p className="text-xs text-muted-foreground">Manage your profile, privacy and active sessions.</p>
        </div>
      </header>

      {/* Settings Scrollable Form */}
      <div className="flex-1 space-y-8 overflow-y-auto p-8">
        <ProfileSection index={1} user={user} toast={toast} />
        <AppearanceSection index={2} toast={toast} />
        <NotificationsSection index={3} toast={toast} />
        <SecuritySection index={4} toast={toast} />
        <PasskeysSection index={5} toast={toast} />
        <DevicesSection index={6} toast={toast} />
        <BlockedSection index={7} toast={toast} />
      </div>
    </div>
  );
}

function SectionShell({ index, title, children }) {
  return (
    <section className="max-w-2xl space-y-4">
      <h3 className="font-heading text-sm font-bold text-foreground">
        {index}. {title}
      </h3>
      <div className="space-y-6 rounded-xl border border-border bg-secondary/40 p-6">{children}</div>
    </section>
  );
}

function ProfileSection({ index, user, toast }) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [statusMessage, setStatusMessage] = useState(user?.statusMessage || '');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    setStatusMessage(user?.statusMessage || '');
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
    <SectionShell index={index} title="Public Profile Customization">
      <div className="flex items-center gap-6">
        <div className="group relative">
          <Avatar name={displayName || user?.displayName} src={user?.avatarUrl} size={80} className="border-2 border-border" />
          <button
            onClick={() => fileRef.current?.click()}
            className="absolute inset-0 flex items-center justify-center rounded-full bg-background/60 opacity-0 transition-opacity group-hover:opacity-100"
            title="Change avatar"
          >
            <Camera size={20} className="text-foreground" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => uploadAvatar(e.target.files?.[0])}
          />
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-semibold text-foreground">Profile Avatar</h4>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Upload a JPEG or PNG image. Recommended size is 256x256 pixels.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1">
          <label className={labelCls}>Display Name</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="space-y-1">
          <label className={labelCls}>Username</label>
          <input value={user?.username || ''} disabled className={`${inputCls} opacity-60`} />
        </div>
      </div>

      <div className="space-y-1">
        <label className={labelCls}>Status Message / Bio</label>
        <textarea
          rows={3}
          value={statusMessage}
          onChange={(e) => setStatusMessage(e.target.value)}
          placeholder="What's on your mind?"
          className={`${inputCls} resize-none`}
        />
      </div>

      <Button onClick={save} loading={saving}>Save Changes</Button>
    </SectionShell>
  );
}

function AppearanceSection({ index, toast }) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    settingsService.getSettings().then(setSettings).catch(() => {});
  }, []);

  if (!settings) return <SectionShell index={index} title="Appearance"><div className="flex justify-center py-6"><Spinner /></div></SectionShell>;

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

  const OptionGroup = ({ label, options, current, onPick, format }) => (
    <div className="space-y-2">
      <label className={labelCls}>{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            onClick={() => onPick(o)}
            disabled={saving}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              current === o ? 'bg-primary text-primary-foreground' : 'bg-accent text-foreground hover:bg-zinc-800'
            }`}
          >
            {format ? format(o) : o}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <SectionShell index={index} title="Appearance">
      <OptionGroup label="Theme" options={['dark', 'light', 'system']} current={settings.theme} onPick={(t) => patch({ theme: t })} format={(t) => t[0].toUpperCase() + t.slice(1)} />
      <OptionGroup
        label="Language"
        options={['en', 'hi', 'es']}
        current={settings.language}
        onPick={(l) => patch({ language: l })}
        format={(l) => ({ en: 'English', hi: 'हिन्दी', es: 'Español' }[l] || l)}
      />
      <OptionGroup label="Text Size" options={['small', 'medium', 'large']} current={settings.fontSize} onPick={(f) => patch({ fontSize: f })} format={(f) => f[0].toUpperCase() + f.slice(1)} />
      <OptionGroup label="Chat Density" options={['compact', 'comfortable', 'spacious']} current={settings.chatDensity} onPick={(d) => patch({ chatDensity: d })} format={(d) => d[0].toUpperCase() + d.slice(1)} />
    </SectionShell>
  );
}

function NotificationsSection({ index, toast }) {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    settingsService.getSettings().then(setSettings).catch(() => {});
  }, []);

  if (!settings) return <SectionShell index={index} title="Notifications & Privacy"><div className="flex justify-center py-6"><Spinner /></div></SectionShell>;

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
    ['typingIndicator', 'Typing indicator', 'Let others see when you are typing'],
    ['showOnlineStatus', 'Online status', 'Show when you are online'],
    ['showLastSeen', 'Last seen', 'Show when you were last active']
  ];

  return (
    <SectionShell index={index} title="Notifications & Privacy">
      <PushRow toast={toast} />
      <div className="space-y-1">
        {rows.map(([key, label, desc]) => (
          <div key={key} className="flex items-center justify-between gap-4 rounded-md px-2 py-3 transition-colors hover:bg-accent/40">
            <div>
              <p className="text-xs font-semibold text-foreground">{label}</p>
              <p className="text-[11px] text-muted-foreground">{desc}</p>
            </div>
            <button
              onClick={() => toggle(key)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${settings[key] ? 'bg-primary' : 'bg-zinc-700'}`}
              role="switch"
              aria-checked={settings[key]}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-all ${settings[key] ? 'left-[22px]' : 'left-0.5'}`}
              />
            </button>
          </div>
        ))}
      </div>
    </SectionShell>
  );
}

function SecuritySection({ index, toast }) {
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
    <SectionShell index={index} title="Security">
      {/* Change password */}
      <div className="space-y-4">
        <h4 className="text-xs font-semibold text-foreground">Change Password</h4>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1">
            <label className={labelCls}>Current Password</label>
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className={labelCls}>New Password</label>
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className={labelCls}>Confirm</label>
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
          </div>
        </div>
        <Button variant="secondary" onClick={changePassword} loading={changing}>Change Password</Button>
      </div>

      <div className="h-px bg-border" />

      {/* MFA */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-semibold text-foreground">TOTP Authenticator App</h4>
              {mfa?.enabled && (
                <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] text-emerald-400 uppercase">Active</span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Secure your account with 2FA codes generated by Google Authenticator or 1Password.
            </p>
          </div>
        </div>

        {mfa === null ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : mfa.enabled ? (
          <div className="space-y-4">
            {backupCodes.length > 0 && (
              <div className="rounded-md bg-background p-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <KeyRound size={12} className="text-primary" /> Backup codes — store these safely:
                </p>
                <div className="grid grid-cols-2 gap-1 font-mono text-xs text-foreground">
                  {backupCodes.map((c) => <span key={c}>{c}</span>)}
                </div>
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <label className={labelCls}>Authenticator code to disable</label>
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className={inputCls}
                />
              </div>
              <Button variant="secondary" onClick={disableMfa}>Disable TOTP</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {mfa.secret && (
              <div className="rounded-md bg-background p-4">
                <p className="mb-2 text-xs text-muted-foreground">Scan with your authenticator app, then enter the code:</p>
                {mfa.otpauthUrl && (
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(mfa.otpauthUrl)}`}
                    alt="MFA QR code"
                    className="mx-auto mb-3 rounded-lg"
                  />
                )}
                <p className="text-center font-mono text-xs text-muted-foreground">Secret: {mfa.secret}</p>
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <label className={labelCls}>Authenticator code</label>
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className={inputCls}
                />
              </div>
              {mfa.secret ? (
                <Button onClick={enableMfa}>Enable</Button>
              ) : (
                <Button variant="secondary" onClick={setupMfa}>Set up TOTP</Button>
              )}
            </div>
          </div>
        )}
      </div>
    </SectionShell>
  );
}

function PasskeysSection({ index, toast }) {
  const [passkeys, setPasskeys] = useState(null);
  const [registering, setRegistering] = useState(false);
  const supported = isPasskeySupported();

  const load = () => {
    passkeyService.listPasskeys()
      .then((data) => setPasskeys(Array.isArray(data) ? data : []))
      .catch(() => setPasskeys([]));
  };

  useEffect(load, []);

  const register = async () => {
    setRegistering(true);
    try {
      await passkeyService.registerPasskey();
      toast('Passkey registered', 'success');
      load();
    } catch (e) {
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
        toast(e.message || 'Could not register passkey', 'error');
      }
    } finally {
      setRegistering(false);
    }
  };

  const remove = async (id) => {
    try {
      await passkeyService.deletePasskey(id);
      toast('Passkey removed', 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not remove passkey', 'error');
    }
  };

  return (
    <SectionShell index={index} title="Passkeys">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Fingerprint size={13} className="text-primary" /> Biometric &amp; Security Keys
            </h4>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Sign in with Face ID, Touch ID, Windows Hello or a hardware security key — no password needed.
            </p>
          </div>
          {supported && (
            <Button variant="secondary" onClick={register} loading={registering}>
              Add passkey
            </Button>
          )}
        </div>

        {!supported && (
          <p className="rounded-md border border-border bg-secondary px-3 py-2 text-[11px] text-muted-foreground">
            This browser does not support passkeys.
          </p>
        )}

        {supported && passkeys === null ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : supported && passkeys?.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted-foreground">
            No passkeys yet. Add one to enable passwordless sign-in.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {(passkeys || []).map((p) => (
              <li key={p.id} className="flex items-center justify-between px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <Fingerprint size={15} className="text-muted-foreground" />
                  <div>
                    <p className="text-xs font-medium text-foreground">
                      {p.nickname || 'Passkey'}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {p.transports ? p.transports.split(',').join(' · ') : 'platform'}
                      {p.backedUp ? ' · synced' : ''}
                      {p.lastUsedAt ? ` · last used ${new Date(p.lastUsedAt).toLocaleDateString()}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => remove(p.id)}
                  className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  title="Remove passkey"
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionShell>
  );
}

function DevicesSection({ index, toast }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [renameId, setRenameId] = useState(null);
  const [renameVal, setRenameVal] = useState('');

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
      toast('Device removed', 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not remove device', 'error');
    }
  };

  return (
    <SectionShell index={index} title="Active Sessions & Devices">
      <p className="text-[11px] text-muted-foreground">
        These devices are currently logged into your Vybe account. You can revoke any session at any time.
      </p>
      {loading ? (
        <div className="flex justify-center py-6"><Spinner /></div>
      ) : devices.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No devices registered.</p>
      ) : (
        <div className="space-y-3">
          {devices.map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-md border border-border bg-background p-3">
              <div className="flex items-center gap-3">
                {d.deviceType === 'mobile' || /mobile|android|iphone/i.test(d.browserName || d.operatingSystem || '') ? (
                  <Smartphone size={20} className="text-muted-foreground" />
                ) : (
                  <Monitor size={20} className="text-primary" />
                )}
                <div>
                  {renameId === d.id ? (
                    <form
                      onSubmit={(e) => { e.preventDefault(); rename(d.id); }}
                      className="flex items-center gap-2"
                    >
                      <input
                        autoFocus
                        value={renameVal}
                        onChange={(e) => setRenameVal(e.target.value)}
                        className="h-7 w-40 rounded border border-input bg-input px-2 text-xs text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                      />
                      <button type="submit" className="text-[11px] font-semibold text-primary hover:underline">Save</button>
                      <button type="button" onClick={() => setRenameId(null)} className="text-[11px] text-muted-foreground hover:underline">Cancel</button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          {d.deviceName || d.browserName || 'Unknown device'}
                        </p>
                        {d.isCurrent && (
                          <span className="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">Current Session</span>
                        )}
                        <button
                          onClick={() => { setRenameId(d.id); setRenameVal(d.deviceName || ''); }}
                          className="text-muted-foreground transition-colors hover:text-foreground"
                          title="Rename device"
                        >
                          <Pencil size={11} />
                        </button>
                      </div>
                    </>
                  )}
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {d.browserName || ''} {d.browserVersion || ''} · {d.operatingSystem || ''}
                    {d.lastSeen ? ` · ${new Date(d.lastSeen).toLocaleDateString()}` : ''}
                  </p>
                </div>
              </div>
              {d.isCurrent ? (
                <span className="font-mono text-[10px] text-emerald-500">Active Now</span>
              ) : (
                <button
                  onClick={() => remove(d.id)}
                  className="text-xs font-medium text-destructive transition-colors hover:underline"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionShell>
  );
}

function PushRow({ toast }) {
  const [state, setState] = useState('unknown'); // unknown | on | off | unsupported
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
      toast('Push notifications enabled', 'success');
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
      toast('Push notifications disabled', 'success');
    } catch (e) {
      toast(e.message || 'Could not disable', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 rounded-md px-2 py-3 transition-colors hover:bg-accent/40">
      <div>
        <p className="text-xs font-semibold text-foreground">Push notifications</p>
        <p className="text-[11px] text-muted-foreground">
          {state === 'on'
            ? 'Browser push is active for calls and messages.'
            : state === 'unsupported'
              ? 'Push is not supported in this browser.'
              : 'Get notified about calls and messages while Vybe is closed.'}
        </p>
      </div>
      {state === 'unsupported' ? (
        <span className="shrink-0 text-[10px] text-muted-foreground">N/A</span>
      ) : state === 'on' ? (
        <div className="flex shrink-0 items-center gap-2">
          <button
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
            disabled={busy}
            className="rounded-md border border-border bg-accent px-3 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            {busy ? '…' : 'Send test'}
          </button>
          <button
            onClick={disable}
            disabled={busy}
            className="rounded-md border border-border bg-accent px-3 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            {busy ? '…' : 'Disable'}
          </button>
        </div>
      ) : (
        <button
          onClick={enable}
          disabled={busy}
          className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? '…' : 'Enable'}
        </button>
      )}
    </div>
  );
}

function BlockedSection({ index, toast }) {
  const blocked = useFriendStore((s) => s.blocked);
  const load = useFriendStore((s) => s.load);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    load();
  }, [load]);

  const unblock = async (userId) => {
    setBusyId(userId);
    try {
      await friendService.unblock(userId);
      toast('User unblocked', 'success');
      load();
    } catch (e) {
      toast(e.message || 'Could not unblock', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const list = Array.isArray(blocked) ? blocked : [];

  return (
    <SectionShell index={index} title="Blocked Users">
      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground">You haven't blocked anyone.</p>
      ) : (
        <div className="space-y-1">
          {list.map((b) => {
            const u = b.blocked || b;
            const name = u.displayName || u.username || 'User';
            return (
              <div key={u.id} className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-accent/40">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={name} src={u.avatarUrl} size={32} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">{name}</p>
                    <p className="truncate text-[10px] text-muted-foreground">@{u.username || 'user'}</p>
                  </div>
                </div>
                <button
                  onClick={() => unblock(u.id)}
                  disabled={busyId === u.id}
                  className="shrink-0 rounded-md border border-border bg-accent px-3 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busyId === u.id ? '…' : 'Unblock'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </SectionShell>
  );
}
