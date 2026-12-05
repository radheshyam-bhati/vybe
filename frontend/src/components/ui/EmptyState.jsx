export default function EmptyState({ icon = '💬', title, description, action }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5 text-3xl">
        {icon}
      </div>
      {title && <h3 className="text-lg font-semibold text-zinc-200">{title}</h3>}
      {description && <p className="max-w-sm text-sm text-zinc-500">{description}</p>}
      {action}
    </div>
  );
}
