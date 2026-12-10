import { useEffect, useState } from 'react';
import { ChevronDown, Lightbulb } from 'lucide-react';
import { mediaService, onMediaEvent } from '../../services/media.service.js';

/**
 * Network Quality Indicator for Call UI
 * Shows real-time connection quality with actionable recommendations
 */
export default function NetworkQualityIndicator() {
  const [quality, setQuality] = useState(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    // Subscribe to connection quality events
    const unsub = onMediaEvent((event, payload) => {
      if (event === 'connection-quality') {
        setQuality(payload);
      }
    });

    // Also get initial quality if already in call
    const initial = mediaService.getNetworkQuality();
    if (initial) setQuality(initial);

    return unsub;
  }, []);

  if (!quality) return null;

  const levelColors = {
    excellent: 'text-green-400 bg-green-500/20 border-green-500/30',
    good: 'text-lime-400 bg-lime-500/20 border-lime-500/30',
    fair: 'text-yellow-400 bg-yellow-500/20 border-yellow-500/30',
    poor: 'text-orange-400 bg-orange-500/20 border-orange-500/30',
    critical: 'text-red-400 bg-red-500/20 border-red-500/30',
  };

  const levelLabels = {
    excellent: 'EXCELLENT',
    good: 'GOOD',
    fair: 'FAIR',
    poor: 'POOR',
    critical: 'CRITICAL',
  };

  const levelDots = {
    excellent: 'bg-emerald-400',
    good: 'bg-lime-400',
    fair: 'bg-amber-400',
    poor: 'bg-orange-400',
    critical: 'bg-red-500',
  };

  const colorClass = levelColors[quality.level] || levelColors.fair;
  const label = levelLabels[quality.level] || quality.level.toUpperCase();
  const dotClass = levelDots[quality.level] || 'bg-zinc-400';

  return (
    <div className={`network-quality-indicator ${colorClass} border rounded-xl backdrop-blur-sm transition-all duration-300`}>
      {/* Compact view */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 p-2 pr-3 cursor-pointer select-none"
        aria-label={`Network quality: ${label}. Click for details.`}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${dotClass} shrink-0`} aria-hidden="true" />
        <span className="font-mono text-xs font-semibold">{label}</span>
        <span className="font-mono text-xs text-white/70">MOS {quality.mos}</span>
        <ChevronDown className={`ml-auto h-3.5 w-3.5 text-white/50 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="px-2 pb-2 border-t border-white/10 animate-slide-down">
          <div className="grid grid-cols-2 gap-2 text-xs mt-1">
            <div className="flex items-center gap-1">
              <span className="text-white/50">RTT</span>
              <span className="font-mono text-white">{quality.rtt}ms</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-white/50">Jitter</span>
              <span className="font-mono text-white">{quality.jitter}ms</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-white/50">Loss</span>
              <span className="font-mono text-white">{quality.packetLoss}%</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-white/50">BW</span>
              <span className="font-mono text-white">{quality.availableBitrate}kbps</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-white/50">Layer</span>
              <span className="font-mono text-white">
                {['Low', 'Med', 'High'][quality.targetLayer] || 'Auto'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-white/50">MOS</span>
              <span className="font-mono text-white">{quality.mos}</span>
            </div>
          </div>

          {quality.actions.length > 0 && (
            <div className="mt-2 pt-2 border-t border-white/10">
              <p className="text-[10px] text-white/60 uppercase tracking-wider mb-1">Recommendations</p>
              <ul className="space-y-1">
                {quality.actions.map((action, i) => (
                  <li key={i} className="flex items-center gap-1.5 text-[11px] text-white/80">
                    <Lightbulb className="h-3.5 w-3.5 text-amber-300/80 shrink-0" />
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}