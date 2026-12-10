import { apiGet, apiPost } from './api.js';

export const invitationService = {
  inviteOrLookup: (email, message) =>
    apiPost('/api/invitations', { email, message }),

  list: () => apiGet('/api/invitations'),

  resend: (id) => apiPost(`/api/invitations/${id}/resend`, {}),

  cancel: (id) => apiPost(`/api/invitations/${id}/cancel`, {}),

  validate: (token) =>
    apiGet(`/api/invitations/validate?token=${encodeURIComponent(token)}`),
};

export default invitationService;
