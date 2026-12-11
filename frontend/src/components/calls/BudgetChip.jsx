import { useState, useEffect } from 'react';
import { AlertTriangle, Info, Clock, Trash2 } from 'lucide-react';
import { getQuotaStatus, preflightCheck, formatMinutes, resetQuota } from '../../services/quota.service.js';
import { useUiStore } from '../../store/uiStore.js';

/**
 * Budget Chip - Shows LiveKit quota usage (ported from Synthetix Engine)
 * Displays remaining participant-minutes and warns when running low
 */
export default function BudgetChip({ 
  expectedParticipants = 2, 
  expectedDurationMinutes = 30,
  showDetails = true 
}) {
  const [quota, setQuota] = useState(getQuotaStatus());
  const [preflight, setPreflight] = useState(null);
  const [showPopover, setShowPopover] = useState(false);
  const toast = useUiStore((s) => s.toast);

  useEffect(() => {
    // Initial check
    updateQuota();
    
    // Update every 30 seconds
    const interval = setInterval(updateQuota, 30_000);
    return () => clearInterval(interval);
  }, [expectedParticipants, expectedDurationMinutes]);

  const updateQuota = () => {
    const status = getQuotaStatus();
    setQuota(status);
    const check = preflightCheck(expectedParticipants, expectedDurationMinutes);
    setPreflight(check);
  };

  const getStatusColor = () => {
    switch (quota.status) {
      case 'critical': return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'warning': return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      default: return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    }
  };

  const getStatusIcon = () => {
    switch (quota.status) {
      case 'critical': return <AlertTriangle className="h-3.5 w-3.5" />;
      case 'warning': return <AlertTriangle className="h-3.5 w-3.5" />;
      default: return <Clock className="h-3.5 w-3.5" />;
    }
  };

  if (!showDetails) {
    return (
      <button
        onClick={() => setShowPopover(!showPopover)}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 border text-[11px] font-medium transition-colors ${getStatusColor()}`}
        title={`LiveKit quota: ${quota.formattedRemaining} remaining`}
      >
        {getStatusIcon()}
        <span>{quota.formattedRemaining}</span>
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowPopover(!showPopover)}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border text-xs font-medium transition-colors ${getStatusColor()}`}
        aria-haspopup="true"
        aria-expanded={showPopover}
      >
        {getStatusIcon()}
        <span className="font-mono">{quota.formattedRemaining}</span>
        <span className="text-[10px] opacity-70">/ {quota.formattedTotal}</span>
        {preflight?.warning && <Info className="h-3 w-3 animate-pulse" />}
      </button>

      {showPopover && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowPopover(false)} />
          <div className="fixed bottom-20 right-4 z-50 w-72 rounded-2xl border border-border bg-card p-4 shadow-2xl animate-slide-up">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-heading text-sm font-semibold">LiveKit Quota Budget</h4>
              <button onClick={() => setShowPopover(false)} className="p-1 text-muted-foreground hover:text-foreground">✕</button>
            </div>

            {/* Progress Bar */}
            <div className="mb-3">
              <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                <span>Used</span>
                <span>{quota.percentUsed.toFixed(0)}%</span>
              </div>
              <div className="h-2 bg-zinc-200 rounded-full overflow-hidden dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    quota.status === 'critical' ? 'bg-red-500' : quota.status === 'warning' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, quota.percentUsed)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                <span>{quota.formattedUsed} used</span>
                <span>{quota.formattedRemaining} left</span>
              </div>
            </div>

            {/* Preflight Check */}
            {preflight && (
              <div className={`mb-3 p-3 rounded-xl text-xs ${
                preflight.allowed ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-red-500/10 border border-red-500/20'
              }`}>
                <div className="flex items-center gap-1.5 mb-1">
                  {preflight.allowed ? (
                    <span className="text-emerald-500">✓</span>
                  ) : (
                    <span className="text-red-500">✕</span>
                  )}
                  <span className="font-medium">
                    {preflight.allowed ? 'Preflight OK' : 'Preflight Failed'}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {preflight.allowed 
                    ? `This call needs ~${formatMinutes(preflight.requiredMinutes)} (${expectedParticipants} × ${expectedDurationMinutes}min)`
                    : preflight.reason}
                </p>
                {preflight.warning && (
                  <p className="text-amber-400 mt-1">{preflight.warning}</p>
                )}
              </div>
            )}

            {/* Estimated Capacity */}
            <div className="mb-3 p-3 rounded-xl bg-secondary/50 border border-border">
              <p className="text-[11px] font-medium text-muted-foreground mb-2">Estimated Capacity</p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-card p-2 rounded-lg border border-border">
                  <p className="text-muted-foreground">4-person rooms</p>
                  <p className="font-mono font-semibold">{quota.estimatedRoomHoursLeft.toFixed(1)}h left</p>
                </div>
                <div className="bg-card p-2 rounded-lg border border-border">
                  <p className="text-muted-foreground">Daily 45-min calls</p>
                  <p className="font-mono font-semibold">{Math.floor(quota.estimatedRoomHoursLeft * 60 / 45)} calls</p>
                </div>
              </div>
            </div>

            {/* Recent Sessions */}
            {quota.sessions && quota.sessions.length > 0 && (
              <div className="mb-3">
                <p className="text-[11px] font-medium text-muted-foreground mb-2">Recent Sessions</p>
                <div className="max-h-32 space-y-1 overflow-y-auto text-[11px]">
                  {quota.sessions
                    .slice(-5)
                    .reverse()
                    .map((s) => (
                      <div key={s.id} className="flex justify-between text-muted-foreground">
                        <span>{new Date(s.timestamp).toLocaleDateString()}</span>
                        <span className="font-mono">{formatMinutes(s.participantMinutes)} ({s.participantCount}×{s.durationMinutes}m)</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Reset Button (dev only) */}
            {process.env.NODE_ENV === 'development' && (
              <button
                onClick={() => {
                  resetQuota();
                  updateQuota();
                  toast('Quota reset', 'info');
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] text-muted-foreground hover:bg-accent"
              >
                <Trash2 className="h-3 w-3" />
                <span>Reset Quota (Dev)</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}