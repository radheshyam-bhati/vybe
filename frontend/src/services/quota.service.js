/**
 * LiveKit Quota Management Service
 * Ported from Synthetix Engine - tracks free-tier limits and enforces preflight checks
 * 
 * LiveKit Cloud Build Free Tier (verified Nov 2026):
 * - 5,000 participant-minutes/month
 * - 100 concurrent participants
 * - 50 GB downstream/month
 * - 60 transcode-minutes/month
 * - HARD CAPS: exceeding = new requests FAIL (no overage billing)
 */

const QUOTA_KEY = 'vybe.livekit.quota';
const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour sliding window

// Free-tier limits (from LiveKit pricing page)
export const LIMITS = {
  PARTICIPANT_MINUTES_MONTH: 5_000,
  CONCURRENT_PARTICIPANTS: 100,
  DOWNSTREAM_GB_MONTH: 50,
  TRANSCODE_MINUTES_MONTH: 60,
  // Derived budgets
  ROOM_HOURS_PER_MONTH: Math.floor(5_000 / (4 * 60)), // ~20 hours for 4-person room
  MAX_ROOM_DURATION_MINUTES: 45, // Recommended max for daily use
};

/**
 * Get current quota usage from localStorage
 */
export function getQuotaUsage() {
  try {
    const stored = localStorage.getItem(QUOTA_KEY);
    if (!stored) return { usedMinutes: 0, sessions: [], lastReset: Date.now() };
    const data = JSON.parse(stored);
    // Reset if older than 30 days
    if (Date.now() - data.lastReset > 30 * 24 * 60 * 60 * 1000) {
      return { usedMinutes: 0, sessions: [], lastReset: Date.now() };
    }
    return data;
  } catch {
    return { usedMinutes: 0, sessions: [], lastReset: Date.now() };
  }
}

/**
 * Save quota usage to localStorage
 */
export function saveQuotaUsage(data) {
  try {
    localStorage.setItem(QUOTA_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('[Quota] Failed to save:', e);
  }
}

/**
 * Record a session's participant-minutes
 * @param {number} participantCount - Number of participants in the room
 * @param {number} durationMinutes - Duration of the session in minutes
 */
export function recordSession(participantCount, durationMinutes) {
  const usage = getQuotaUsage();
  const participantMinutes = participantCount * durationMinutes;
  
  usage.usedMinutes += participantMinutes;
  usage.sessions.push({
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    participantCount,
    durationMinutes,
    participantMinutes,
  });
  
  // Keep only last 30 days
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  usage.sessions = usage.sessions.filter(s => s.timestamp > cutoff);
  // Recalculate usedMinutes from sessions
  usage.usedMinutes = usage.sessions.reduce((sum, s) => sum + s.participantMinutes, 0);
  
  saveQuotaUsage(usage);
  return usage;
}

/**
 * Get remaining quota
 */
export function getRemainingQuota() {
  const usage = getQuotaUsage();
  const remaining = LIMITS.PARTICIPANT_MINUTES_MONTH - usage.usedMinutes;
  return {
    used: usage.usedMinutes,
    remaining: Math.max(0, remaining),
    total: LIMITS.PARTICIPANT_MINUTES_MONTH,
    percentUsed: (usage.usedMinutes / LIMITS.PARTICIPANT_MINUTES_MONTH) * 100,
    estimatedRoomHoursLeft: Math.max(0, remaining / (4 * 60)), // Assuming 4-person rooms
  };
}

/**
 * Preflight check - can we start a new session?
 * @param {number} expectedParticipants - Expected number of participants
 * @param {number} expectedDurationMinutes - Expected duration in minutes
 * @returns {Object} { allowed: boolean, reason?: string, remainingMinutes: number }
 */
export function preflightCheck(expectedParticipants = 2, expectedDurationMinutes = 30) {
  const quota = getRemainingQuota();
  const requiredMinutes = expectedParticipants * expectedDurationMinutes;
  
  if (quota.remaining < requiredMinutes) {
    return {
      allowed: false,
      reason: `Insufficient LiveKit quota. Need ${requiredMinutes} participant-minutes, have ${quota.remaining} remaining.`,
      requiredMinutes,
      remainingMinutes: quota.remaining,
    };
  }
  
  // Warn if this session would use >50% of remaining quota
  if (requiredMinutes > quota.remaining * 0.5) {
    return {
      allowed: true,
      warning: `This session would use ${requiredMinutes} of ${quota.remaining} remaining participant-minutes (${Math.round((requiredMinutes/quota.remaining)*100)}%).`,
      requiredMinutes,
      remainingMinutes: quota.remaining,
    };
  }
  
  return {
    allowed: true,
    requiredMinutes,
    remainingMinutes: quota.remaining,
  };
}

/**
 * Format minutes as human-readable string
 */
export function formatMinutes(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/**
 * Get quota status for UI display
 */
export function getQuotaStatus() {
  const quota = getRemainingQuota();
  const status = quota.percentUsed >= 90 ? 'critical' : quota.percentUsed >= 70 ? 'warning' : 'ok';
  return {
    ...quota,
    status,
    formattedUsed: formatMinutes(quota.used),
    formattedRemaining: formatMinutes(quota.remaining),
    formattedTotal: formatMinutes(quota.total),
  };
}

/**
 * Reset quota (for testing or new month)
 */
export function resetQuota() {
  saveQuotaUsage({ usedMinutes: 0, sessions: [], lastReset: Date.now() });
}

/**
 * Estimate participant-minutes for a planned call
 * @param {number} participantCount 
 * @param {number} durationMinutes 
 * @returns {Object} { participantMinutes, roomHours }
 */
export function estimateCallCost(participantCount, durationMinutes) {
  const participantMinutes = participantCount * durationMinutes;
  return {
    participantMinutes,
    roomHours: participantMinutes / 60,
    percentOfMonthlyBudget: (participantMinutes / LIMITS.PARTICIPANT_MINUTES_MONTH) * 100,
  };
}