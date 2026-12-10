import { useEffect } from 'react';
import { useAuthStore } from '../../store/authStore.js';
import Spinner from './Spinner.jsx';
import { ensureCsrfToken } from '../../services/api.js';

export function BootGate({ children }) {
  const status = useAuthStore((s) => s.status);
  const init = useAuthStore((s) => s.init);

  useEffect(() => {
    ensureCsrfToken().finally(() => init());
  }, [init]);

  if (status === 'loading') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-background">
        <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-primary text-2xl font-black text-primary-foreground">
          V
        </div>
        <Spinner size="lg" />
      </div>
    );
  }

  return children;
}
