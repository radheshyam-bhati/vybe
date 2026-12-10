import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Mic, Video, Volume2, ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';
import { mediaService } from '../../services/media.service.js';
import { useUiStore } from '../../store/uiStore.js';

export default function DeviceSettingsDrawer({ open, onClose }) {
  const toast = useUiStore((s) => s.toast);
  const [devices, setDevices] = useState({ audioinput: [], videoinput: [], audiooutput: [] });
  const [selected, setSelected] = useState(() => mediaService.getSelectedDevices());
  const [perms, setPerms] = useState({ microphone: 'unknown', camera: 'unknown' });
  const [micLevel, setMicLevel] = useState(0);
  const [testingAudio, setTestingAudio] = useState(false);
  const previewVideoRef = useRef(null);
  const previewStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const speakerSupported = mediaService.isAudioOutputSelectionSupported();

  const refreshDevices = useCallback(async () => {
    try {
      const [list, p] = await Promise.all([
        mediaService.listMediaDevices(),
        mediaService.getDevicePermissions(),
      ]);
      setDevices(list);
      setPerms(p);
    } catch {
      // ignore enumeration errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshDevices();
    const unsub = mediaService.onDeviceChange(refreshDevices);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [open, refreshDevices, onClose]);

  // Live microphone level meter while drawer is open
  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicLevel(0);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const audioConstraint = selected.audioinput ? { deviceId: { exact: selected.audioinput } } : true;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs(data[i] - 128) / 128;
            if (v > peak) peak = v;
          }
          setMicLevel(Math.min(100, Math.round(peak * 220)));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setMicLevel(0);
      }
    })();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      setMicLevel(0);
    };
  }, [open, selected.audioinput]);

  // Live camera preview while drawer is open
  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    let cancelled = false;
    (async () => {
      try {
        const videoConstraint = selected.videoinput
          ? { deviceId: { exact: selected.videoinput }, width: { ideal: 640 }, height: { ideal: 360 } }
          : { width: { ideal: 640 }, height: { ideal: 360 } };
        const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        previewStreamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
        }
      } catch {
        if (previewVideoRef.current) previewVideoRef.current.srcObject = null;
      }
    })();

    return () => {
      cancelled = true;
      previewStreamRef.current?.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    };
  }, [open, selected.videoinput]);

  const handleSelect = async (kind, deviceId) => {
    setSelected((prev) => ({ ...prev, [kind]: deviceId }));
    if (deviceId) {
      const ok = await mediaService.switchDevice(kind, deviceId);
      if (ok) toast('Device updated', 'success');
    }
  };

  const playTestTone = async () => {
    if (testingAudio) return;
    setTestingAudio(true);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setTimeout(() => {
        ctx.close().catch(() => {});
        setTestingAudio(false);
      }, 400);
    } catch {
      setTestingAudio(false);
      toast('Could not play test sound', 'error');
    }
  };

  if (!open) return null;

  const permBadge = (state) => {
    if (state === 'granted') {
      return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-500">Allowed</span>;
    }
    if (state === 'denied') {
      return <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-medium text-destructive">Blocked</span>;
    }
    if (state === 'prompt') {
      return <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-500">Ask</span>;
    }
    return <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Auto</span>;
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-label="Audio & Video Settings"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-card text-foreground shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h3 className="font-heading text-sm font-semibold">Audio &amp; Video Devices</h3>
            <p className="text-xs text-muted-foreground">Test and switch devices without dropping the call</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={refreshDevices}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Refresh devices"
            >
              <RefreshCw size={15} />
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Permission summary */}
          <div className="rounded-xl border border-border bg-muted/40 p-3.5">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-foreground">
              <ShieldCheck size={14} className="text-primary" />
              <span>Browser Permissions</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-border bg-background px-2.5 py-2">
                <span className="text-muted-foreground">Microphone</span>
                {permBadge(perms.microphone)}
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-background px-2.5 py-2">
                <span className="text-muted-foreground">Camera</span>
                {permBadge(perms.camera)}
              </div>
            </div>
            {(perms.microphone === 'denied' || perms.camera === 'denied') && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-destructive">
                <AlertTriangle size={12} />
                <span>Permission blocked in browser settings. Click the lock icon in your address bar to allow access.</span>
              </p>
            )}
          </div>

          {/* Microphone */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Mic size={14} className="text-primary" />
              <span>Microphone</span>
            </label>
            <select
              value={selected.audioinput}
              onChange={(e) => handleSelect('audioinput', e.target.value)}
              className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
            >
              <option value="">System Default</option>
              {devices.audioinput.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))}
            </select>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Input level</span>
                <span>{micLevel > 5 ? 'Detecting voice' : 'Quiet'}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
                  style={{ width: `${micLevel}%` }}
                />
              </div>
            </div>
          </div>

          {/* Speaker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Volume2 size={14} className="text-primary" />
                <span>Speaker / Output</span>
              </label>
              <button
                type="button"
                onClick={playTestTone}
                disabled={testingAudio}
                className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
              >
                {testingAudio ? 'Playing…' : 'Test Sound'}
              </button>
            </div>
            {speakerSupported ? (
              <select
                value={selected.audiooutput}
                onChange={(e) => handleSelect('audiooutput', e.target.value)}
                className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
              >
                <option value="">System Default</option>
                {devices.audiooutput.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Speaker ${i + 1}`}
                  </option>
                ))}
              </select>
            ) : (
              <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
                Your browser manages speaker routing through the OS audio settings.
              </p>
            )}
          </div>

          {/* Camera */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Video size={14} className="text-primary" />
              <span>Camera</span>
            </label>
            <select
              value={selected.videoinput}
              onChange={(e) => handleSelect('videoinput', e.target.value)}
              className="w-full rounded-lg border border-border bg-input px-3 py-2 text-xs text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
            >
              <option value="">System Default</option>
              {devices.videoinput.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))}
            </select>
            <div className="relative aspect-video overflow-hidden rounded-xl border border-border bg-zinc-950">
              <video
                ref={previewVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full -scale-x-100 object-cover"
              />
              {devices.videoinput.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                  No camera detected
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
