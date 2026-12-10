import { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  ShieldCheck,
  Users,
  Smartphone,
  Flag,
  ScrollText,
  LayoutDashboard,
  Search,
  LogOut,
  Download,
  CircleAlert,
  KeyRound,
  Mail
} from 'lucide-react';
import adminService, { clearAdminSession } from '../services/admin.service.js';
import { useUiStore } from '../store/uiStore.js';
import Avatar from '../components/ui/Avatar.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const TABS = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'devices', label: 'Devices', icon: Smartphone },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'logs', label: 'Audit log', icon: ScrollText },
  { id: 'account', label: 'Account', icon: KeyRound }
];

const inputCls =
  'rounded-md border border-border bg-input px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground transition-all focus:ring-1 focus:ring-ring focus:outline-none';

function StatCard({ label, value, icon: Icon, accent, sub }) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">{label}</span>
        <Icon size={16} className="text-muted-foreground" />
      </div>
      <div className="flex items-baseline gap-2">
        <span className={`font-heading text-2xl font-bold ${accent || 'text-foreground'}`}>{value}</span>
        {sub && <span className="font-mono text-[10px] font-semibold text-emerald-500">{sub}</span>}
      </div>
      <p className="text-[10px] text-muted-foreground">{sub || ' '}</p>
    </div>
  );
}

function Pill({ children, tone = 'zinc' }) {
  const tones = {
    zinc: 'border-border bg-accent text-muted-foreground',
    green: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400',
    amber: 'border-amber-500/20 bg-amber-500/10 text-amber-400',
    red: 'border-red-500/20 bg-red-500/10 text-red-400'
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

function AdminLogin({ onAuthed }) {
  const toast = useUiStore((s) => s.toast);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!username || !password) return setError('Enter your admin credentials.');
    setBusy(true);
    setError('');
    try {
      await adminService.login(username, password);
      toast('Signed in to the admin console', 'success');
      onAuthed();
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-2xl"
      >
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Shield size={22} />
          </div>
          <h1 className="font-heading text-xl font-bold text-foreground">Admin console</h1>
          <p className="mt-1 text-xs text-muted-foreground">Restricted area — admin credentials required</p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-red-950/60 px-4 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-muted-foreground uppercase">Username</label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          className={`mb-4 w-full ${inputCls} h-10`}
          placeholder="admin"
        />

        <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-muted-foreground uppercase">Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          className={`mb-6 w-full ${inputCls} h-10`}
          placeholder="••••••••"
        />

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? <Spinner className="h-4 w-4" /> : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

function DashboardTab() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminService
      .dashboard()
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatCard label="Total users" value={stats?.totalUsers ?? '—'} icon={Users} sub="Registered accounts" />
      <StatCard label="Registered devices" value={stats?.totalDevices ?? '—'} icon={Smartphone} sub="Trusted endpoints" />
      <StatCard
        label="Pending reports"
        value={stats?.pendingReports ?? '—'}
        icon={Flag}
        accent="text-destructive"
        sub="Awaiting moderation"
      />
    </div>
  );
}

function UsersTab() {
  const toast = useUiStore((s) => s.toast);
  const [q, setQ] = useState('');
  const [data, setData] = useState({ content: [], totalPages: 0, totalElements: 0 });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  async function load(nextPage = 0, query = q) {
    setLoading(true);
    try {
      setData(await adminService.listUsers({ q: query, page: nextPage, size: 20 }));
    } catch {
      setData({ content: [], totalPages: 0 });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function search(e) {
    e.preventDefault();
    setPage(0);
    load(0, q);
  }

  async function suspend(u) {
    setBusyId(u.id);
    try {
      await adminService.suspendUser(u.id);
      toast(u.active ? 'User suspended' : 'User restored', 'success');
      load(page);
    } catch (err) {
      toast(err.message || 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(u) {
    if (!window.confirm(`Permanently delete @${u.username}? This cannot be undone.`)) return;
    setBusyId(u.id);
    try {
      await adminService.deleteUser(u.id);
      toast('User deleted', 'success');
      load(page);
    } catch (err) {
      toast(err.message || 'Delete failed', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Table Header / Filters */}
      <div className="flex flex-col justify-between gap-3 border-b border-border bg-secondary/20 p-5 sm:flex-row sm:items-center">
        <h3 className="font-heading text-sm font-bold text-foreground">User Directory</h3>
        <form onSubmit={search} className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute top-2 left-2.5 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search users..."
              className={`${inputCls} w-44 pl-8`}
            />
          </div>
          <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800">
            Search
          </button>
        </form>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-secondary/10 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              <th className="p-4">User</th>
              <th className="hidden p-4 md:table-cell">Email</th>
              <th className="hidden p-4 sm:table-cell">Status</th>
              <th className="hidden p-4 lg:table-cell">Joined</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                  <Spinner className="mx-auto h-5 w-5" />
                </td>
              </tr>
            ) : data.content.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">No users found.</td>
              </tr>
            ) : (
              data.content.map((u) => (
                <tr key={u.id} className="transition-colors hover:bg-accent/20">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.displayName} size={32} />
                      <div>
                        <p className="font-semibold text-foreground">{u.displayName || u.username}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden p-4 text-muted-foreground md:table-cell">{u.email}</td>
                  <td className="hidden p-4 sm:table-cell">
                    <div className="flex flex-wrap gap-1.5">
                      <Pill tone={u.active ? 'green' : 'red'}>{u.active ? 'Active' : 'Suspended'}</Pill>
                      {!u.emailVerified && <Pill tone="amber">Unverified</Pill>}
                    </div>
                  </td>
                  <td className="hidden p-4 text-muted-foreground lg:table-cell">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => suspend(u)}
                        disabled={busyId === u.id}
                        className={`rounded px-2 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                          u.active
                            ? 'bg-accent text-foreground hover:bg-zinc-800'
                            : 'bg-primary text-primary-foreground hover:opacity-90'
                        }`}
                      >
                        {u.active ? 'Suspend' : 'Restore'}
                      </button>
                      <button
                        onClick={() => remove(u)}
                        disabled={busyId === u.id}
                        className="rounded px-2 py-1 text-[10px] font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {data.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border bg-secondary/10 px-4 py-3 text-xs text-muted-foreground">
          <span>Page {page + 1} of {data.totalPages}</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="rounded border border-border bg-accent px-2.5 py-1 text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(data.totalPages - 1, p + 1))}
              disabled={page >= data.totalPages - 1}
              className="rounded border border-border bg-accent px-2.5 py-1 text-foreground transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DevicesTab() {
  const toast = useUiStore((s) => s.toast);
  const [data, setData] = useState({ content: [], totalPages: 0 });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  async function load(nextPage = 0) {
    setLoading(true);
    try {
      setData(await adminService.listDevices({ page: nextPage, size: 20 }));
    } catch {
      setData({ content: [], totalPages: 0 });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(page);
  }, [page]);

  async function remove(d) {
    if (!window.confirm(`Remove device "${d.deviceName || d.deviceUuid}"? Its sessions will be revoked.`)) return;
    try {
      await adminService.forceRemoveDevice(d.id);
      toast('Device removed', 'success');
      load(page);
    } catch (err) {
      toast(err.message || 'Remove failed', 'error');
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-secondary/10 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              <th className="p-4">Device</th>
              <th className="hidden p-4 sm:table-cell">Owner</th>
              <th className="hidden p-4 md:table-cell">Last seen</th>
              <th className="hidden p-4 md:table-cell">Trust</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                  <Spinner className="mx-auto h-5 w-5" />
                </td>
              </tr>
            ) : data.content.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">No devices registered.</td>
              </tr>
            ) : (
              data.content.map((d) => (
                <tr key={d.id} className="transition-colors hover:bg-accent/20">
                  <td className="p-4">
                    <p className="font-semibold text-foreground">{d.deviceName || 'Unnamed device'}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{d.deviceUuid}</p>
                  </td>
                  <td className="hidden p-4 text-muted-foreground sm:table-cell">{d.userName}</td>
                  <td className="hidden p-4 text-muted-foreground md:table-cell">
                    {d.lastSeen ? new Date(d.lastSeen).toLocaleString() : '—'}
                  </td>
                  <td className="hidden p-4 md:table-cell">
                    <Pill tone={d.trusted ? 'green' : 'zinc'}>{d.trusted ? 'Trusted' : 'Untrusted'}</Pill>
                  </td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => remove(d)}
                      className="rounded px-2 py-1 text-[10px] font-semibold text-destructive transition-colors hover:bg-destructive/10"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportsTab() {
  const toast = useUiStore((s) => s.toast);
  const [status, setStatus] = useState('');
  const [data, setData] = useState({ content: [], totalPages: 0 });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  async function load(nextPage = 0, filter = status) {
    setLoading(true);
    try {
      setData(await adminService.listReports({ status: filter, page: nextPage, size: 20 }));
    } catch {
      setData({ content: [], totalPages: 0 });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function changeFilter(f) {
    setStatus(f);
    setPage(0);
    load(0, f);
  }

  async function review(r, newStatus) {
    try {
      await adminService.reviewReport(r.id, newStatus);
      toast('Report updated', 'success');
      load(page);
    } catch (err) {
      toast(err.message || 'Update failed', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { value: '', label: 'All' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'REVIEWED', label: 'Reviewed' },
          { value: 'RESOLVED', label: 'Resolved' }
        ].map((f) => (
          <button
            key={f.value}
            onClick={() => changeFilter(f.value)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              status === f.value
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-accent text-muted-foreground hover:text-foreground'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : data.content.length === 0 ? (
          <div className="rounded-xl border border-border bg-card py-16 text-center text-xs text-muted-foreground">
            No reports in this view.
          </div>
        ) : (
          data.content.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-zinc-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={r.status === 'PENDING' ? 'amber' : 'green'}>{r.status}</Pill>
                    <Pill tone="zinc">{r.reasonCategory}</Pill>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{r.reporter}</span>
                    <span> reported </span>
                    <span className="font-semibold text-foreground">{r.reportedUser}</span>
                  </p>
                  {r.description && <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>}
                  <p className="mt-2 font-mono text-[10px] text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</p>
                </div>
                {r.status === 'PENDING' && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      onClick={() => review(r, 'RESOLVED')}
                      className="rounded-md bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/25"
                    >
                      Resolve
                    </button>
                    <button
                      onClick={() => review(r, 'REVIEWED')}
                      className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <MessageReportsSection statusFilter={status} />
    </div>
  );
}

function MessageReportsSection({ statusFilter }) {
  const toast = useUiStore((s) => s.toast);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const data = await adminService.listMessageReports({ status: statusFilter, size: 20 });
      setItems(data?.content || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  async function resolve(r, newStatus) {
    try {
      await adminService.resolveMessageReport(r.id, newStatus);
      toast('Message report updated', 'success');
      load();
    } catch (err) {
      toast(err.message || 'Update failed', 'error');
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Message reports
      </h3>
      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner className="h-5 w-5" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card py-10 text-center text-xs text-muted-foreground">
          No message reports in this view.
        </div>
      ) : (
        items.map((r) => (
          <div
            key={r.id}
            className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-zinc-700"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone="zinc">Message</Pill>
                  <Pill tone={r.status === 'PENDING' ? 'amber' : 'green'}>{r.status}</Pill>
                  <Pill tone="zinc">{r.reason}</Pill>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{r.reporter}</span>
                  <span> reported a message</span>
                  {r.conversationId && (
                    <span className="font-mono text-[10px]"> · conv {r.conversationId.slice(0, 8)}</span>
                  )}
                </p>
                {r.description && <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>}
                <p className="mt-2 font-mono text-[10px] text-muted-foreground">{r.createdAt ? new Date(r.createdAt).toLocaleString() : ''}</p>
              </div>
              {r.status === 'PENDING' && (
                <div className="flex shrink-0 gap-2">
                  <button
                    onClick={() => resolve(r, 'RESOLVED')}
                    className="rounded-md bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/25"
                  >
                    Resolve
                  </button>
                  <button
                    onClick={() => resolve(r, 'REVIEWED')}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function LogsTab() {
  const [filter, setFilter] = useState('week');
  const [data, setData] = useState({ content: [] });
  const [loading, setLoading] = useState(true);

  async function load(f = filter) {
    setLoading(true);
    try {
      setData(await adminService.logs({ filter: f, size: 30 }));
    } catch {
      setData({ content: [] });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(f) {
    setFilter(f);
    load(f);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {['today', 'week', 'month'].map((f) => (
          <button
            key={f}
            onClick={() => change(f)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === f
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-accent text-muted-foreground hover:text-foreground'
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : data.content.length === 0 ? (
          <div className="py-16 text-center text-xs text-muted-foreground">No audit events for this period.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {data.content.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-accent/20">
                <span className="rounded border border-border bg-accent px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground uppercase">{l.action}</span>
                <span className="text-muted-foreground">{l.entity}</span>
                {l.entityId && <span className="font-mono text-[10px] text-muted-foreground">{l.entityId.slice(0, 8)}</span>}
                <span className="ml-auto font-mono text-[10px] text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AccountTab({ admin, onUpdated, onRevoked }) {
  const toast = useUiStore((s) => s.toast);
  const [email, setEmail] = useState(admin?.email || '');
  const [emailBusy, setEmailBusy] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);

  const saveEmail = async (e) => {
    e.preventDefault();
    setEmailBusy(true);
    try {
      const updated = await adminService.updateMe(email.trim());
      onUpdated?.(updated);
      toast('Admin email updated', 'success');
    } catch (err) {
      toast(err.message || 'Could not update email', 'error');
    } finally {
      setEmailBusy(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return toast('New passwords do not match', 'error');
    if (pw.next.length < 8) return toast('Password must be at least 8 characters', 'error');
    setPwBusy(true);
    try {
      await adminService.changePassword(pw.current, pw.next);
      toast('Password changed — sign in again', 'success');
      onRevoked?.();
    } catch (err) {
      toast(err.message || 'Could not change password', 'error');
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
          <Mail size={13} /> Admin profile
        </h3>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Signed in as <span className="font-mono text-foreground">{admin?.username}</span> ({admin?.role})
        </p>
        <form onSubmit={saveEmail} className="mt-3 flex items-center gap-2">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={emailBusy}
            className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {emailBusy ? '…' : 'Save'}
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
          <KeyRound size={13} /> Change password
        </h3>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Changing your password revokes all active admin sessions.
        </p>
        <form onSubmit={changePassword} className="mt-3 space-y-2">
          <input
            type="password"
            required
            autoComplete="current-password"
            value={pw.current}
            onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))}
            placeholder="Current password"
            className={`${inputCls} w-full`}
          />
          <input
            type="password"
            required
            autoComplete="new-password"
            value={pw.next}
            onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))}
            placeholder="New password (min 8 chars)"
            className={`${inputCls} w-full`}
          />
          <input
            type="password"
            required
            autoComplete="new-password"
            value={pw.confirm}
            onChange={(e) => setPw((s) => ({ ...s, confirm: e.target.value }))}
            placeholder="Confirm new password"
            className={`${inputCls} w-full`}
          />
          <button
            type="submit"
            disabled={pwBusy}
            className="w-full rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pwBusy ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const toast = useUiStore((s) => s.toast);
  const [authed, setAuthed] = useState(null); // null = checking
  const [admin, setAdmin] = useState(null);
  const [tab, setTab] = useState('dashboard');

  useEffect(() => {
    adminService
      .me()
      .then((me) => {
        setAdmin(me);
        setAuthed(true);
      })
      .catch(() => setAuthed(false));
  }, []);

  async function logout() {
    try {
      await adminService.logout();
    } catch {
      /* ignore */
    }
    clearAdminSession();
    setAuthed(false);
    setAdmin(null);
    toast('Signed out of admin console');
  }

  if (authed === null) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (!authed) {
    return <AdminLogin onAuthed={() => { setAuthed(true); adminService.me().then(setAdmin).catch(() => {}); }} />;
  }

  const content = useMemo(() => {
    switch (tab) {
      case 'users':
        return <UsersTab />;
      case 'devices':
        return <DevicesTab />;
      case 'reports':
        return <ReportsTab />;
      case 'logs':
        return <LogsTab />;
      case 'account':
        return <AccountTab admin={admin} onUpdated={setAdmin} onRevoked={() => setAuthed(false)} />;
      default:
        return <DashboardTab />;
    }
  }, [tab, admin]);

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Admin Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-background/90 px-8 backdrop-blur-md">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground">
            <Shield size={18} className="text-primary" />
            Vybe Admin Control Panel
          </h1>
          <p className="text-xs text-muted-foreground">
            Monitor platform connections, security logs, and user policies. Signed in as{' '}
            <span className="font-mono text-foreground">{admin?.username}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            All Services Operational
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-zinc-800"
          >
            <LogOut size={12} />
            Sign out
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-6 py-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:bg-accent/40 hover:text-foreground'
            }`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6">{content}</div>
    </div>
  );
}
