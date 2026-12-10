export default function Spinner({ size = 'md', className = '' }) {
  const px = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-10 w-10' : 'h-6 w-6';
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground ${px} ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}
