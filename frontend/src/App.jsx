import { RouterProvider } from 'react-router-dom';
import { router } from './routes/index.jsx';
import { BootGate } from './components/ui/BootGate.jsx';
import ToastHost from './components/ui/ToastHost.jsx';
import CallOverlays from './components/calls/CallOverlays.jsx';

export default function App() {
  return (
    <BootGate>
      <RouterProvider router={router} />
      <CallOverlays />
      <ToastHost />
    </BootGate>
  );
}
