import { useEffect, useMemo, useState } from 'react';
import adminService from '../services/admin.service.js';
import { useUiStore } from '../store/uiStore.js';
import Avatar from '../components/ui/Avatar.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const TABS = [
  { id: 'dashboard', label: 'Overview', icon: '📊' },
  { id: 'users', label: 'Users', icon: '👥' },
  { id: 'devices', label: 'Devices', icon: '📱' },
  { id: 'reports', label: 'Reports', icon: '🚩' },
  { id: 'logs', label: 'Audit log', icon: '🧾' }
];

function StatCard({ label, value, icon, accent }) {
  return (
    <div className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition-all duration-300 hover:border-white/20 hover:bg-white/[0.05]">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-400">{label}</p>
        <span className="text-lg">{icon}</span>
      </div>
      <p className={`mt-2 text-3xl font-bold tracking-tight ${accent || 'text-white'}`}>{value}</p>
    </div>
  );
}

function Pill({ children, tone = 'zinc' }) {
  const tones = {
    zinc: 'bg-zinc-500/15 text-zinc-300',
    green: 'bg-emerald-500/15 text-emerald-300',
    amber: 'bg-amber-500/15 text-amber-300',
    red: 'bg-rose-500/15 text-rose-300'
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>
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
    <div className="flex h-full items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-8 shadow-2xl backdrop-blur"
      >
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-2xl shadow-lg shadow-violet-500/25">
            🛡️
          </div>
          <h1 className="text-xl font-bold text-white">Admin console</h1>
          <p className="mt-1 text-sm text-zinc-500">Restricted area — admin credentials required</p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <label className="mb-1.5 block text-sm font-medium text-zinc-300">Username</label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          className="mb-4 w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
          placeholder="admin"
        />

        <label className="mb-1.5 block text-sm font-medium text-zinc-300">Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          className="mb-6 w-full rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
          placeholder="••••••••"
        />

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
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
      <StatCard label="Total users" value={stats?.totalUsers ?? '—'} icon="👥" />
      <StatCard label="Registered devices" value={stats?.totalDevices ?? '—'} icon="📱" />
      <StatCard label="Pending reports" value={stats?.pendingReports ?? '—'} icon="🚩" accent="text-amber-300" />
    </div>
  );
}

function UsersTab() {
  const toast = useUiStore((s) => s.toast);
  const [q, setQ] = useState('');
  const [data, setData] = useState({ content: [], totalPages: 0 });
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
    <div>
      <form onSubmit={search} className="mb-4 flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by username…"
          className="flex-1 rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5 text-sm text-white outline-none transition focus:border-violet-500/60 focus:ring-2 focus:ring-violet-500/20"
        />
        <button
          type="submit"
          className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
        >
          Search
        </button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-white/10 bg-white/[0.04] text-xs uppercase tracking-wider text-zinc-400">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="hidden px-4 py-3 md:table-cell">Email</th>
              <th className="hidden px-4 py-3 sm:table-cell">Status</th>
              <th className="hidden px-4 py-3 lg:table-cell">Joined</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
                  <Spinner className="mx-auto h-5 w-5" />
                </td>
              </tr>
            ) : data.content.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
                  No users found.
                </td>
              </tr>
            ) : (
              data.content.map((u) => (
                <tr key={u.id} className="transition hover:bg-white/[0.03]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.displayName} size={34} />
                      <div>
                        <p className="font-medium text-white">{u.displayName || u.username}</p>
                        <p className="text-xs text-zinc-500">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-zinc-400 md:table-cell">{u.email}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <div className="flex flex-wrap gap-1.5">
                      <Pill tone={u.active ? 'green' : 'red'}>{u.active ? 'Active' : 'Suspended'}</Pill>
                      {!u.emailVerified && <Pill tone="amber">Unverified</Pill>}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-zinc-400 lg:table-cell">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => suspend(u)}
                        disabled={busyId === u.id}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                          u.active
                            ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                            : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        }`}
                      >
                        {u.active ? 'Suspend' : 'Restore'}
                      </button>
                      <button
                        onClick={() => remove(u)}
                        disabled={busyId === u.id}
                        className="rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/25 disabled:opacity-50"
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

      {data.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-400">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/15 disabled:opacity-40"
          >
            ← Prev
          </button>
          <span>
            Page {page + 1} of {data.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(data.totalPages - 1, p + 1))}
            disabled={page >= data.totalPages - 1}
            className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/15 disabled:opacity-40"
          >
            Next →
          </button>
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
    <div className="overflow-hidden rounded-2xl border border-white/10">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-white/10 bg-white/[0.04] text-xs uppercase tracking-wider text-zinc-400">
          <tr>
            <th className="px-4 py-3">Device</th>
            <th className="hidden px-4 py-3 sm:table-cell">Owner</th>
            <th className="hidden px-4 py-3 md:table-cell">Last seen</th>
            <th className="hidden px-4 py-3 md:table-cell">Trust</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {loading ? (
            <tr>
              <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
                <Spinner className="mx-auto h-5 w-5" />
              </td>
            </tr>
          ) : data.content.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
                No devices registered.
              </td>
            </tr>
          ) : (
            data.content.map((d) => (
              <tr key={d.id} className="transition hover:bg-white/[0.03]">
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{d.deviceName || 'Unnamed device'}</p>
                  <p className="font-mono text-xs text-zinc-500">{d.deviceUuid}</p>
                </td>
                <td className="hidden px-4 py-3 text-zinc-400 sm:table-cell">{d.userName}</td>
                <td className="hidden px-4 py-3 text-zinc-400 md:table-cell">
                  {d.lastSeen ? new Date(d.lastSeen).toLocaleString() : '—'}
                </td>
                <td className="hidden px-4 py-3 md:table-cell">
                  <Pill tone={d.trusted ? 'green' : 'zinc'}>{d.trusted ? 'Trusted' : 'Untrusted'}</Pill>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => remove(d)}
                    className="rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/25"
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
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { value: '', label: 'All' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'REVIEWED', label: 'Reviewed' },
          { value: 'RESOLVED', label: 'Resolved' }
        ].map((f) => (
          <button
            key={f.value}
            onClick={() => changeFilter(f.value)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              status === f.value
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/25'
                : 'bg-white/10 text-zinc-300 hover:bg-white/15'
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
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-16 text-center text-zinc-500">
            No reports in this view.
          </div>
        ) : (
          data.content.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={r.status === 'PENDING' ? 'amber' : 'green'}>{r.status}</Pill>
                    <Pill tone="zinc">{r.reasonCategory}</Pill>
                  </div>
                  <p className="mt-2 text-sm text-zinc-300">
                    <span className="font-medium text-white">{r.reporter}</span>
                    <span className="text-zinc-500"> reported </span>
                    <span className="font-medium text-white">{r.reportedUser}</span>
                  </p>
                  {r.description && <p className="mt-1 text-sm text-zinc-400">{r.description}</p>}
                  <p className="mt-2 text-xs text-zinc-600">{new Date(r.createdAt).toLocaleString()}</p>
                </div>
                {r.status === 'PENDING' && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      onClick={() => review(r, 'RESOLVED')}
                      className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                    >
                      Resolve
                    </button>
                    <button
                      onClick={() => review(r, 'REVIEWED')}
                      className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/15"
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

      {data.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-400">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/15 disabled:opacity-40"
          >
            ← Prev
          </button>
          <span>
            Page {page + 1} of {data.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(data.totalPages - 1, p + 1))}
            disabled={page >= data.totalPages - 1}
            className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/15 disabled:opacity-40"
          >
            Next →
          </button>
        </div>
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
    <div>
      <div className="mb-4 flex gap-2">
        {['today', 'week', 'month'].map((f) => (
          <button
            key={f}
            onClick={() => change(f)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium capitalize transition ${
              filter === f
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/25'
                : 'bg-white/10 text-zinc-300 hover:bg-white/15'
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/10">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : data.content.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">No audit events for this period.</div>
        ) : (
          <ul className="divide-y divide-white/5">
            {data.content.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-white/[0.03]">
                <span className="font-mono text-xs text-violet-300">{l.action}</span>
                <span className="text-zinc-400">{l.entity}</span>
                {l.entityId && <span className="font-mono text-xs text-zinc-600">{l.entityId.slice(0, 8)}</span>}
                <span className="ml-auto text-xs text-zinc-600">{new Date(l.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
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
    setAuthed(false);
    setAdmin(null);
    toast('Signed out of admin console');
  }

  if (authed === null) {
    return (
      <div className="flex h-full items-center justify-center">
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
      default:
        return <DashboardTab />;
    }
  }, [tab]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <div>
          <h1 className="text-lg font-semibold text-white">Admin console</h1>
          <p className="text-xs text-zinc-500">Signed in as {admin?.username}</p>
        </div>
        <button
          onClick={logout}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:bg-white/15 hover:text-white"
        >
          Sign out
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-white/10 px-4 py-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === t.id
                ? 'bg-white/10 text-white shadow-inner'
                : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            }`}
          >
            <span className="text-base">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">{content}</div>
    </div>
  );
}
