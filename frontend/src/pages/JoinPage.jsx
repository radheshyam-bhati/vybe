import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users, CheckCircle2, CircleAlert } from 'lucide-react';
import { conversationService } from '../services/conversation.service.js';
import { useConversationStore } from '../store/conversationStore.js';
import Spinner from '../components/ui/Spinner.jsx';

/**
 * Group invite landing page — /join?code=<token>. Resolves the invite via
 * POST /api/conversations/join/{token} then opens the conversation.
 */
export default function JoinPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState('working'); // working | ok | error
  const [message, setMessage] = useState('');

  useEffect(() => {
    const code = params.get('code');
    if (!code) {
      setState('error');
      setMessage('This invite link is missing its code.');
      return;
    }
    (async () => {
      try {
        const res = await conversationService.joinByCode(code);
        const data = res?.data || res;
        const convId = data?.conversationId || data?.id;
        await useConversationStore.getState().load();
        if (convId) useConversationStore.getState().setActive(convId);
        setState('ok');
        setMessage(data?.message || 'You joined the group.');
        setTimeout(() => navigate('/'), 1200);
      } catch (e) {
        setState('error');
        setMessage(e.message || 'This invite link is invalid or has expired.');
      }
    })();
  }, [params, navigate]);

  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Users size={22} />
        </div>
        {state === 'working' && (
          <>
            <Spinner className="mx-auto h-6 w-6" />
            <p className="mt-4 text-sm text-muted-foreground">Joining group…</p>
          </>
        )}
        {state === 'ok' && (
          <>
            <CheckCircle2 size={28} className="mx-auto text-emerald-500" />
            <p className="mt-3 text-sm font-semibold text-foreground">{message}</p>
            <p className="mt-1 text-xs text-muted-foreground">Opening Vybe…</p>
          </>
        )}
        {state === 'error' && (
          <>
            <CircleAlert size={28} className="mx-auto text-destructive" />
            <p className="mt-3 text-sm font-semibold text-foreground">Couldn't join</p>
            <p className="mt-1 text-xs text-muted-foreground">{message}</p>
            <button
              onClick={() => navigate('/')}
              className="mt-5 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Go to Vybe
            </button>
          </>
        )}
      </div>
    </div>
  );
}
