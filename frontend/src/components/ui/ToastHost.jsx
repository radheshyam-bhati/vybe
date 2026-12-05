import { useUiStore } from '../../store/uiStore.js';

const styles = {
  info: 'border-white/10 bg-zinc-900/95',
  success: 'border-emerald-500/40 bg-emerald-950/90',
  error: 'border-red-500/40 bg-red-950/90'
};

export default function ToastHost() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-80 flex-col gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`pointer-events-auto animate-slide-up rounded-xl border px-4 py-3 text-left text-sm text-zinc-100 shadow-xl backdrop-blur ${styles[t.type] || styles.info}`}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
