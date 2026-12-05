import { useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { realtime } from '../services/realtime.js';
import Avatar from '../components/ui/Avatar.jsx';

const nav = [
  { to: '/', icon: '💬', label: 'Chats', end: true },
  { to: '/calls', icon: '📞', label: 'Calls' },
  { to: '/settings', icon: '⚙️', label: 'Settings' },
  { to: '/admin', icon: '🛡️', label: 'Admin' }
];

export default function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const connected = useUiStore((s) => s.connected);
  const navigate = useNavigate();

  // Establish the realtime WebSocket once inside the app; tear down on unmount.
  useEffect(() => {
    realtime.start();
    return () => realtime.stop();
  }, []);

  const onLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-full bg-zinc-950 text-zinc-100">
      {/* Left rail */}
      <aside className="flex w-16 shrink-0 flex-col items-center border-r border-white/10 bg-zinc-950 py-4">
        <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-lg font-black text-white shadow-lg shadow-brand-950/40">
          V
        </div>

        <nav className="flex flex-1 flex-col items-center gap-2">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={item.label}
              className={({ isActive }) =>
                `flex h-11 w-11 items-center justify-center rounded-xl text-xl transition-all ${
                  isActive
                    ? 'bg-brand-600/20 ring-1 ring-brand-500/50'
                    : 'hover:bg-white/10'
                }`
              }
            >
              {item.icon}
            </NavLink>
          ))}
        </nav>

        <div className="flex flex-col items-center gap-3">
          <span
            title={connected ? 'Connected' : 'Reconnecting…'}
            className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-500' : 'animate-pulse-soft bg-amber-500'}`}
          />
          <button
            onClick={onLogout}
            title="Sign out"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-xl transition-colors hover:bg-red-500/15"
          >
            🚪
          </button>
          <div className="flex flex-col items-center gap-1">
            <Avatar name={user?.displayName} src={user?.avatarUrl} size={34} />
            <span className="w-14 truncate text-center text-[10px] text-zinc-500">
              {user?.displayName?.split(' ')[0]}
            </span>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
