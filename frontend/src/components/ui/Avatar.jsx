export default function Avatar({ name = '', src, online, size = 40, className = '' }) {
  const initials = (name || '?')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const palette = [
    'bg-zinc-700',
    'bg-zinc-800',
    'bg-neutral-700',
    'bg-stone-700',
    'bg-zinc-600',
    'bg-neutral-800'
  ];
  const color = palette[(name || '').length % palette.length];

  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt={name}
          className="h-full w-full rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center rounded-full ${color} font-bold text-foreground select-none`}
          style={{ fontSize: Math.max(10, size * 0.38) }}
        >
          {initials}
        </div>
      )}
      {online !== undefined && (
        <span
          className={`absolute right-0 bottom-0 block rounded-full ring-2 ring-background ${
            online ? 'bg-emerald-500' : 'bg-zinc-600'
          }`}
          style={{ width: Math.max(8, size * 0.24), height: Math.max(8, size * 0.24) }}
        />
      )}
    </div>
  );
}
