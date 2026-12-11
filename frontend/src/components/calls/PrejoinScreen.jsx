import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Settings,
  CheckCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { mediaService } from '../../services/media.service.js';
import { useCallStore } from '../../store/callStore.js';
import { useUiStore } from '../../store/uiStore.js';
import Spinner from '../ui/Spinner.jsx';

/**
 * Pre-join screen for 1:1 calls and group calls
 * Mirrors Synthetix Engine's Studio pre-join with device check and live preview
 */
export default function PrejoinScreen({
  callType = 'video', // 'audio' | 'video'
  onJoin,
  onCancel,
  conversationId,
  peerName = 'Call',
}) {
  const navigate = useNavigate();
  const toast = useUiStore((s) => s.toast);
  const setCallState = useCallStore((s) => s.setCallState);

  const [state, setState] = useState('checking'); // checking | ready | joining | error
  const [error, setError] = useState('');
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [devices, setDevices] = useState({ audioinput: [], videoinput: [], audiooutput: [] });
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedCam, setSelectedCam] = useState('');
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [permissions, setPermissions] = useState({ microphone: 'unknown', camera: 'unknown' });
  const [micLevel, setMicLevel] = useState(0);
  const [previewStream, setPreviewStream] = useState(null);

  const videoRef = useRef(null);
  const micAnalyserRef = useRef(null);
  const micAnimationRef = useRef(null);
  const previewCleanupRef = useRef(() => {});

  // Load saved device preferences
  useEffect(() => {
    const savedMic = sessionStorage.getItem('vybe.pref.mic');
    const savedCam = sessionStorage.getItem('vybe.pref.cam');
    const savedSpeaker = sessionStorage.getItem('vybe.pref.speaker');
    if (savedMic) setSelectedMic(savedMic);
    if (savedCam) setSelectedCam(savedCam);
    if (savedSpeaker) setSelectedSpeaker(savedSpeaker);
  }, []);

  // Initial device check and permissions
  useEffect(() => {
    let cancelled = false;

    async function checkDevices() {
      setState('checking');
      try {
        // Check permissions
        const perms = await mediaService.getDevicePermissions();
        if (!cancelled) setPermissions(perms);

        // Enumerate devices
        const devs = await mediaService.listMediaDevices();
        if (!cancelled) setDevices(devs);

        // Auto-select first available if none saved
        if (!selectedMic && devs.audioinput.length > 0) {
          setSelectedMic(devs.audioinput[0].deviceId);
        }
        if (!selectedCam && devs.videoinput.length > 0) {
          setSelectedCam(devs.videoinput[0].deviceId);
        }
        if (!selectedSpeaker && devs.audiooutput.length > 0) {
          setSelectedSpeaker(devs.audiooutput[0].deviceId);
        }

        // Test microphone access for level meter
        if (perms.microphone === 'granted') {
          startMicTest();
        }

        // Start camera preview if permission granted
        if (perms.camera === 'granted' && camOn) {
          startCameraPreview();
        }

        if (!cancelled) setState('ready');
      } catch (e) {
        if (!cancelled) {
          setError(e.message || 'Failed to access media devices');
          setState('error');
        }
      }
    }

    checkDevices();

    // Listen for device changes
    const unsubDeviceChange = mediaService.onDeviceChange(() => {
      mediaService.listMediaDevices().then(setDevices);
    });

    return () => {
      cancelled = true;
      unsubDeviceChange();
      stopMicTest();
      stopCameraPreview();
    };
  }, [selectedMic, selectedCam, camOn]);

  // Start microphone test for level meter
  const startMicTest = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: selectedMic ? { exact: selectedMic } : true },
        video: false,
      });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      micAnalyserRef.current = analyser;
      micAnimationRef.current = requestAnimationFrame(updateMicLevel);
      previewCleanupRef.current = () => {
        stream.getTracks().forEach(t => t.stop());
        audioCtx.close();
      };
    } catch (e) {
      console.warn('[Prejoin] Mic test failed:', e);
    }
  }, [selectedMic]);

  const stopMicTest = useCallback(() => {
    if (micAnimationRef.current) cancelAnimationFrame(micAnimationRef.current);
    if (previewCleanupRef.current) previewCleanupRef.current();
    micAnalyserRef.current = null;
  }, []);

  const updateMicLevel = useCallback(() => {
    if (!micAnalyserRef.current) return;
    const data = new Uint8Array(micAnalyserRef.current.frequencyBinCount);
    micAnalyserRef.current.getByteFrequencyData(data);
    const sum = data.reduce((a, b) => a + b, 0);
    const avg = sum / data.length;
    setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
    micAnimationRef.current = requestAnimationFrame(updateMicLevel);
  }, []);

  // Camera preview
  const startCameraPreview = useCallback(async () => {
    if (!videoRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: selectedCam ? { exact: selectedCam } : true,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      previewCleanupRef.current = () => {
        stream.getTracks().forEach(t => t.stop());
        if (videoRef.current) videoRef.current.srcObject = null;
      };
      setPreviewStream(stream);
    } catch (e) {
      console.warn('[Prejoin] Camera preview failed:', e);
      setCamOn(false);
      toast('Camera unavailable', 'error');
    }
  }, [selectedCam, toast]);

  const stopCameraPreview = useCallback(() => {
    if (previewCleanupRef.current) previewCleanupRef.current();
    setPreviewStream(null);
  }, []);

  // Toggle mic
  const toggleMic = async () => {
    const target = !micOn;
    setMicOn(target);
    if (target) {
      await startMicTest();
    } else {
      stopMicTest();
    }
  };

  // Toggle camera
  const toggleCam = async () => {
    const target = !camOn;
    setCamOn(target);
    if (target) {
      await startCameraPreview();
    } else {
      stopCameraPreview();
    }
  };

  // Save device preferences
  const saveDevicePref = (kind, deviceId) => {
    sessionStorage.setItem(`vybe.pref.${kind}`, deviceId);
    if (kind === 'audioinput') setSelectedMic(deviceId);
    else if (kind === 'videoinput') setSelectedCam(deviceId);
    else if (kind === 'audiooutput') setSelectedSpeaker(deviceId);
  };

  // Handle join
  const handleJoin = async (e) => {
    e?.preventDefault();
    setState('joining');
    try {
      // Save device preferences
      if (selectedMic) sessionStorage.setItem('vybe.pref.mic', selectedMic);
      if (selectedCam) sessionStorage.setItem('vybe.pref.cam', selectedCam);
      if (selectedSpeaker) sessionStorage.setItem('vybe.pref.speaker', selectedSpeaker);

      // Join with selected devices and mic/cam state
      await onJoin({
        publishAudio: micOn,
        publishVideo: camOn && callType === 'video',
        selectedDevices: {
          audioinput: selectedMic || undefined,
          videoinput: selectedCam || undefined,
          audiooutput: selectedSpeaker || undefined,
        },
      });
    } catch (err) {
      setState('error');
      setError(err.message || 'Failed to join call');
      toast(err.message || 'Could not join call', 'error');
    }
  };

  // Permission status badge
  const PermBadge = ({ perm, label }) => {
    const styles = {
      granted: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
      denied: 'bg-red-500/20 text-red-400 border-red-500/30',
      prompt: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
      unknown: 'bg-zinc-500/20 text-zinc-400 border-zinc-500/30',
    };
    const icons = {
      granted: <CheckCircle size={10} />,
      denied: <AlertCircle size={10} />,
      prompt: <AlertCircle size={10} />,
      unknown: <AlertCircle size={10} />,
    };
    const labels = {
      granted: 'Allowed',
      denied: 'Blocked',
      prompt: 'Ask',
      unknown: 'Unknown',
    };
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${styles[perm]}`}>
        {icons[perm]} {labels[perm]}
      </span>
    );
  };

  // Mic level indicator
  const MicLevelBar = () => (
    <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden" role="img" aria-label={`Microphone level ${micLevel}%`}>
      <div
        className={`h-full rounded-full transition-all duration-75 ${
          micLevel > 50 ? 'bg-emerald-500' : micLevel > 20 ? 'bg-amber-500' : 'bg-primary'
        }`}
        style={{ width: `${micLevel}%` }}
      />
    </div>
  );

  if (state === 'checking') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-background p-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <Spinner className="h-8 w-8 text-primary" />
          <p className="text-sm text-muted-foreground">Checking camera and microphone…</p>
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-background p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl text-center">
          <AlertCircle className="mx-auto h-12 w-12 text-destructive" />
          <h2 className="mt-4 font-heading text-lg font-bold text-foreground">Unable to Access Devices</h2>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <div className="mt-6 flex gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Reload & Retry
            </button>
            <button
              onClick={onCancel}
              className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-accent"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4 sm:p-6">
      <div className="w-full max-w-xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="border-b border-border px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              {callType === 'video' ? <Video size={20} /> : <Mic size={20} />}
            </div>
            <div>
              <h1 className="font-heading text-lg font-bold text-foreground">
                Join {callType === 'video' ? 'Video Call' : 'Voice Call'}
              </h1>
              <p className="text-sm text-muted-foreground">with {peerName}</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Cancel"
          >
            <Settings size={18} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Camera Preview */}
          {callType === 'video' && (
            <div className="relative aspect-video rounded-xl bg-zinc-900 overflow-hidden border border-border">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
                style={{ display: camOn && previewStream ? 'block' : 'none' }}
              />
              {!camOn || !previewStream ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-zinc-400 p-4">
                  <VideoOff className="h-12 w-12 opacity-50" />
                  <p className="text-sm font-medium">Camera Off</p>
                  <p className="text-xs text-center">Click "Camera ON" to preview</p>
                </div>
              ) : null}
            </div>
          )}

          {/* Mic Level Meter */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Microphone Level</span>
              <PermBadge perm={permissions.microphone} label="Microphone" />
            </div>
            <MicLevelBar />
          </div>

          {/* Audio/Video Toggles */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-all ${
                micOn
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                  : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              {micOn ? <Mic size={18} /> : <MicOff size={18} />}
              <span>{micOn ? 'Mic ON' : 'Mic OFF'}</span>
            </button>
            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleCam}
                className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-all ${
                  camOn
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                    : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                {camOn ? <Video size={18} /> : <VideoOff size={18} />}
                <span>{camOn ? 'Camera ON' : 'Camera OFF'}</span>
              </button>
            )}
          </div>

          {/* Device Selection */}
          <details className="group border border-border rounded-xl overflow-hidden bg-secondary/30">
            <summary className="flex items-center justify-between p-4 cursor-pointer list-none">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">Audio & Video Devices</span>
              </div>
              <span className="text-xs text-muted-foreground">Click to expand</span>
            </summary>
            <div className="border-t border-border p-4 space-y-4">
              {devices.audioinput.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Microphone</label>
                  <select
                    value={selectedMic}
                    onChange={(e) => saveDevicePref('audioinput', e.target.value)}
                    className="w-full h-10 rounded-lg border border-border bg-input px-3 text-sm text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  >
                    {devices.audioinput.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Microphone ${d.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {callType === 'video' && devices.videoinput.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Camera</label>
                  <select
                    value={selectedCam}
                    onChange={(e) => {
                      saveDevicePref('videoinput', e.target.value);
                      if (camOn) {
                        stopCameraPreview();
                        startCameraPreview();
                      }
                    }}
                    className="w-full h-10 rounded-lg border border-border bg-input px-3 text-sm text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  >
                    {devices.videoinput.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${d.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {devices.audiooutput.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Speaker</label>
                  <select
                    value={selectedSpeaker}
                    onChange={(e) => saveDevicePref('audiooutput', e.target.value)}
                    className="w-full h-10 rounded-lg border border-border bg-input px-3 text-sm text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  >
                    {devices.audiooutput.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Speaker ${d.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted-foreground">Requires HTTPS and user interaction to switch</p>
                </div>
              )}
              {(devices.audioinput.length === 0 && devices.videoinput.length === 0) && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No media devices detected. Please connect a microphone or camera.
                </p>
              )}
            </div>
          </details>

          {/* Permission Help */}
          {(permissions.microphone === 'denied' || permissions.camera === 'denied') && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-400">
              <p className="font-medium">Permission Blocked</p>
              <p className="mt-1">
                Click the lock icon in your browser's address bar to allow camera/microphone access, then reload.
              </p>
            </div>
          )}

          {/* Join Button */}
          <button
            type="button"
            onClick={handleJoin}
            disabled={state === 'joining'}
            className="w-full h-12 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {state === 'joining' ? (
              <>
                <Spinner className="h-4 w-4" />
                <span>Joining…</span>
              </>
            ) : (
              <>
                {callType === 'video' ? <Video size={16} /> : <Mic size={16} />}
                <span>Join {callType === 'video' ? 'Video Call' : 'Voice Call'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}