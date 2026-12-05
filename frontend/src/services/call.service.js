import { apiGet, apiPost, apiPatch } from './api.js';

export const callService = {
  invite: (conversationId, callType = 'audio') =>
    apiPost('/api/calls/invite', { conversationId, callType }),

  end: (callId) => apiPost(`/api/calls/${callId}/end`, {}),

  join: (callId) => apiPost(`/api/calls/${callId}/join`, {}),

  leave: (callId) => apiPost(`/api/calls/${callId}/leave`, {}),

  history: (conversationId) =>
    apiGet(conversationId ? `/api/calls/history?conversationId=${conversationId}` : '/api/calls/history'),

  createMeeting: (title, startTime, conversationId) =>
    apiPost('/api/meetings', { title, startTime, conversationId }),

  listMeetings: () => apiGet('/api/meetings'),

  updateMeetingStatus: (meetingId, status) =>
    apiPatch(`/api/meetings/${meetingId}/status`, { status })
};

export default callService;
