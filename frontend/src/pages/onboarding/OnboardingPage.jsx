import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ShieldCheck } from 'lucide-react';
import { cryptoService } from '../../services/crypto.service.js';
import { useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Button from '../../components/ui/Button.jsx';
import Spinner from '../../components/ui/Spinner.jsx';

export default function OnboardingPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const toast = useUiStore((s) => s.toast);
  const [state, setState] = useState('keys'); // keys | phrase | confirm
  const [error, setError] = useState(null);
  const [phrase, setPhrase] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await cryptoService.initE2EE(user?.id);
        if (!alive) return;
        const words = cryptoService.generateRecoveryPhrase();
        setPhrase(words);
        setState('phrase');
      } catch (e) {
        console.error('[Onboarding] key generation failed:', e);
        if (alive) {
          setError('Encryption keys could not be generated. Please try again.');
          setState('keys');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  const words = useMemo(() => phrase.split(' '), [phrase]);

  const copyPhrase = async () => {
    try {
      await navigator.clipboard.writeText(phrase);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const finish = () => {
    toast('Encryption ready', 'success');
    navigate('/');
  };

  if (state === 'keys') {
    return (
      <div className="flex flex-col items-center gap-5 py-10 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <ShieldCheck className="h-8 w-8" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Generating encryption keys</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            We're creating your identity keys and secure pre-keys. This happens on your device and
            takes a few seconds.
          </p>
        </div>
        <Spinner size="lg" />
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    );
  }

  if (state === 'phrase') {
    return (
      <div className="space-y-5">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-foreground">Save your recovery phrase</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            These 24 words can restore your encryption keys if you lose this device. Write them
            down and store them somewhere safe. Anyone with this phrase can read your messages.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
          {words.map((w, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="text-xs text-muted-foreground tabular-nums">{i + 1}.</span>
              <span className="font-medium text-foreground">{w}</span>
            </div>
          ))}
        </div>

        <Button variant="secondary" className="w-full" onClick={copyPhrase}>
          {copied ? (
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-4 w-4" />
              <span>Copied</span>
            </span>
          ) : (
            'Copy phrase'
          )}
        </Button>

        <label className="flex items-start gap-3 rounded-xl border border-border bg-accent/50 p-3 text-sm text-foreground">
          <input
            type="checkbox"
            className="mt-0.5 accent-primary"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          <span>I've written down my recovery phrase and understand it can't be recovered if lost.</span>
        </label>

        <Button className="w-full" disabled={!confirmed} onClick={finish}>
          Finish setup
        </Button>
      </div>
    );
  }

  return null;
}
