import { Link, Outlet } from 'react-router-dom';

export default function AuthLayout() {
  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-zinc-950 p-4">
      {/* ambient glows */}
      <div className="pointer-events-none absolute -top-40 -left-40 h-96 w-96 rounded-full bg-brand-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 -bottom-40 h-96 w-96 rounded-full bg-fuchsia-600/10 blur-3xl" />

      <div className="relative w-full max-w-md animate-fade-in">
        <div className="mb-8 flex flex-col items-center gap-3">
          <Link
            to="/login"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-2xl font-black text-white shadow-lg shadow-brand-950/50"
          >
            V
          </Link>
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight text-white">Vybe</h1>
            <p className="text-sm text-zinc-500">Private messaging, end-to-end encrypted</p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <Outlet />
        </div>

        <p className="mt-6 text-center text-xs text-zinc-600">
          Messages are encrypted end-to-end. Vybe can't read them.
        </p>
      </div>
    </div>
  );
}
