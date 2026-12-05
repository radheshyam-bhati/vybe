import { useCallStore } from '../../store/callStore.js';
import CallPanel from './CallPanel.jsx';
import IncomingCallModal from './IncomingCallModal.jsx';

/**
 * Global call overlays: renders the in-call panel and the incoming-call
 * ringing modal wherever the user is in the app.
 */
export default function CallOverlays() {
  const activeCall = useCallStore((s) => s.activeCall);
  const incoming = useCallStore((s) => s.incoming);

  return (
    <>
      {activeCall && <CallPanel />}
      {incoming && !activeCall && <IncomingCallModal />}
    </>
  );
}
