import { useEffect } from 'react';
import { useCallStore } from '../../store/callStore.js';
import ScreenShareControls from './ScreenShareControls.jsx';
import { createPortal } from 'react-dom';

/**
 * Modal wrapper for ScreenShareControls
 * Renders as portal to avoid z-index issues
 */
export default function ScreenShareModal() {
  const show = useCallStore((s) => s.showScreenShareControls);
  const setShow = useCallStore((s) => s.setShowScreenShareControls);
  const screenShare = useCallStore((s) => s.screenShare);

  useEffect(() => {
    // Close on Escape
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && show) {
        setShow(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [show, setShow]);

  if (!show) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm" onClick={() => setShow(false)}>
      <div className="mx-4 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <ScreenShareControls onClose={() => setShow(false)} />
      </div>
    </div>,
    document.body
  );
}