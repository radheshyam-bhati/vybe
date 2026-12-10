import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

/**
 * User-facing reports (distinct from the admin review endpoints, which live
 * under /api/admin/reports and are driven by admin.service.js).
 */
export const reportService = {
  reportUser: ({ reportedUserId, reasonCategory, description = '' }) =>
    apiPost('/api/reports', { reportedUserId, reasonCategory, description }),

  reportMessage: ({ messageId, reason, description = '' }) =>
    apiPost('/api/reports/message', { messageId, reason, description })
};

export default reportService;
