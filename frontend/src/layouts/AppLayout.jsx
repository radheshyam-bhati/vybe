import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { MessageSquare, Video, Settings, Shield, LogOut, Search } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { realtime } from '../services/realtime.js';
import { checkAdminSession } from '../services/admin.service.js';
import Avatar from '../components/ui/Avatar.jsx';
import NotificationCenter from '../components/notifications/NotificationCenter.jsx';
import GlobalSearch from '../components/search/GlobalSearch.jsx';
import ThemeToggle from '../components/ui/ThemeToggle.jsx';

const nav = [
  { to: '/', icon: MessageSquare, label: 'Workspace', end: true },
  { to: '/calls', icon: Video, label: 'Video Call & Meetings' },
  { to: '/settings', icon: Settings, label: 'Settings & Privacy' }
];

// Only surfaced once an admin session exists — the console is invisible otherwise.
const adminNav = { to: '/admin', icon: Shield, label: 'Admin Console' };

const mobileNav = nav.slice(0, 3); // Workspace, Calls, Settings on mobile

export default function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const connected = useUiStore((s) => s.connected);
  const setGlobalSearchOpen = useUiStore((s) => s.setGlobalSearchOpen);
  const navigate = useNavigate();
  const [showAdmin, setShowAdmin] = useState(false);

  useEffect(() => {
    let alive = true;
    checkAdminSession().then((isAdmin) => {
      if (alive) setShowAdmin(isAdmin);
    });
    return () => {
      alive = false;
    };
  }, []);

  const navItems = showAdmin ? [...nav, adminNav] : nav;

  // Establish the realtime WebSocket once inside the app; tear down on unmount.
  useEffect(() => {
    realtime.start();
    return () => realtime.stop();
  }, []);

  // ⌘K / Ctrl+K opens global search from anywhere in the app.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setGlobalSearchOpen]);

  const onLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background text-foreground md:flex-row">
      {/* Desktop icon rail */}
      <aside className="hidden w-16 shrink-0 flex-col items-center justify-between border-r border-border bg-secondary py-6 md:flex">
        <div className="flex w-full flex-col items-center gap-6">
          {/* Premium Vybe Logo */}
          <Link
            to="/"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 font-heading text-xl font-black tracking-tighter text-white shadow-md shadow-brand-600/25 transition-transform hover:scale-105"
          >
            V
          </Link>

          {/* Search trigger */}
          <button
            onClick={() => setGlobalSearchOpen(true)}
            title="Search (⌘K)"
            className="flex h-12 w-12 items-center justify-center rounded-lg text-muted-foreground transition-all duration-200 hover:bg-accent/50 hover:text-foreground"
          >
            <Search size={20} />
          </button>

          {/* Nav Icons */}
          <nav className="flex w-full flex-col items-center gap-4 px-2">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={item.label}
                className={({ isActive }) =>
                  `flex h-12 w-12 items-center justify-center rounded-lg transition-all duration-200 ${
                    isActive
                      ? 'bg-accent text-primary'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  }`
                }
              >
                <item.icon size={20} />
              </NavLink>
            ))}
          </nav>
        </div>

        {/* User Profile & Status Indicator */}
        <div className="flex flex-col items-center gap-4">
          <NotificationCenter />
          <ThemeToggle />
          <span
            title={connected ? 'Connected' : 'Reconnecting…'}
            className={`h-3 w-3 rounded-full border-2 border-secondary ${connected ? 'bg-emerald-500' : 'animate-pulse-soft bg-amber-500'}`}
          />
          <button
            onClick={onLogout}
            title="Sign out"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
          >
            <LogOut size={18} />
          </button>
          <NavLink to="/settings" title="User Settings" className="relative cursor-pointer">
            <Avatar name={user?.displayName} src={user?.avatarUrl} size={40} />
            <span className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-secondary bg-emerald-500" />
          </NavLink>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-secondary px-4 md:hidden">
        <Link to="/" className="flex h-8 w-8 items-center justify-center rounded-md bg-primary font-heading text-sm font-black text-primary-foreground">
          V
        </Link>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setGlobalSearchOpen(true)}
            className="rounded-lg p-2 text-muted-foreground"
            title="Search"
          >
            <Search size={18} />
          </button>
          <NotificationCenter />
          <ThemeToggle />
        </div>
      </header>

      {/* Main content */}
      <main className="min-h-0 min-w-0 flex-1">
        <Outlet />
      </main>

      {/* Mobile bottom navigation */}
      <nav className="flex h-14 shrink-0 items-center justify-around border-t border-border bg-secondary pb-[env(safe-area-inset-bottom)] md:hidden">
        {mobileNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-4 py-1.5 text-[10px] font-medium transition-colors ${
                isActive ? 'text-primary' : 'text-muted-foreground'
              }`
            }
          >
            <item.icon size={20} />
            {item.label.split(' ')[0]}
          </NavLink>
        ))}
        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-4 py-1.5 text-[10px] font-medium transition-colors ${
              isActive ? 'text-primary' : 'text-muted-foreground'
            }`
          }
        >
          <Avatar name={user?.displayName} src={user?.avatarUrl} size={20} />
          Profile
        </NavLink>
      </nav>

      <GlobalSearch />
    </div>
  );
}
