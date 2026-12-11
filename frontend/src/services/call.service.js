import { apiGet, apiPost, apiPatch } from './api.js';

export const callService = {
  invite: (conversationId, callType = 'audio') =>
    apiPost('/api/calls/invite', { conversationId, callType }),

  end: (callId) => apiPost(`/api/calls/${callId}/end`, {}),

  join: (callId) => apiPost(`/api/calls/${callId}/join`, {}),

  leave: (callId) => apiPost(`/api/calls/${callId}/leave`, {}),

  history: (conversationId) =>
    apiGet(conversationId ? `/api/calls/history?conversationId=${conversationId}` : '/api/calls/history'),

  createMeeting: (title, startTime, conversationId, instant = false) =>
    apiPost('/api/meetings', { title, startTime, conversationId, instant }),

  updateMeeting: (meetingId, { title, startTime }) =>
    apiPatch(`/api/meetings/${meetingId}`, { title, startTime }),

  listMeetings: () => apiGet('/api/meetings'),

  updateMeetingStatus: (meetingId, status) =>
    apiPatch(`/api/meetings/${meetingId}/status`, { status }),

  getMeeting: (id) => apiGet(`/api/meetings/${id}`),

  // Resolve a public /meeting/<token> invite link (requires auth).
  resolveMeetingLink: (token) => apiGet(`/api/meetings/join/${encodeURIComponent(token)}`),

  // Email a meeting invitation to one or multiple addresses.
  inviteMeetingEmail: (meetingId, emailOrEmails) =>
    apiPost(
      `/api/meetings/${meetingId}/invite-email`,
      Array.isArray(emailOrEmails) ? { emails: emailOrEmails } : { email: emailOrEmails }
    ),

  // Regenerate a meeting's invite link (creator-only; invalidates previous link).
  regenerateMeetingLink: (meetingId) =>
    apiPost(`/api/meetings/${meetingId}/regenerate-link`, {}),

  // Mint a LiveKit access token for a meeting-* media room.
  roomToken: (room) => apiPost('/api/meetings/room-token', { room }),

  // Refresh a call's media token (callId-scoped endpoint).
  callToken: (callId) => apiPost(`/api/calls/${callId}/token`, {}),

  // Persistent meeting chat & participant leave (supports authenticated users or guestToken)
  listMeetingMessages: (meetingId, page = 0, size = 50, guestToken = null) =>
    apiGet(
      `/api/meetings/${meetingId}/messages?page=${page}&size=${size}`,
      guestToken ? { headers: { 'X-Meeting-Guest-Token': guestToken } } : undefined
    ),

  sendMeetingMessage: (meetingId, content, guestToken = null) =>
    apiPost(
      `/api/meetings/${meetingId}/messages`,
      { content },
      guestToken ? { headers: { 'X-Meeting-Guest-Token': guestToken } } : undefined
    ),

  leaveMeeting: (meetingId, guestToken = null) =>
    apiPost(
      `/api/meetings/${meetingId}/leave`,
      {},
      guestToken ? { headers: { 'X-Meeting-Guest-Token': guestToken } } : undefined
    )
};

export default callService;
