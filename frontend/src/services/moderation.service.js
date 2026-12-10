import { apiGet, apiPost } from './api.js';

/** Group moderation: timed mutes and warnings (moderator-only endpoints). */
export const moderationService = {
  mute: (userId, groupId, { reason = '', durationMinutes = 60 } = {}) =>
    apiPost('/api/moderation/mute', { userId, groupId, reason, durationMinutes }),
  unmute: (userId, groupId) =>
    apiPost('/api/moderation/unmute', { userId, groupId }),
  warn: (userId, { groupId = null, reason = '' } = {}) =>
    apiPost('/api/moderation/warn', { userId, groupId, reason }),
  mutes: (groupId) => apiGet(`/api/moderation/mutes/${groupId}`),
  warnings: (groupId, userId) => apiGet(`/api/moderation/warnings/${groupId}/${userId}`)
};

export default moderationService;
