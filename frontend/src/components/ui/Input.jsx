import { forwardRef } from 'react';

const Input = forwardRef(function Input(
  { label, error, hint, className = '', id, ...props },
  ref
) {
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-muted-foreground">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={`h-11 w-full rounded-lg border bg-input px-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:outline-none focus:ring-1 ${
          error
            ? 'border-destructive/60 focus:ring-destructive'
            : 'border-border focus:ring-ring focus:border-border'
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
});

export default Input;
