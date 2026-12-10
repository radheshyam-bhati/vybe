import { apiGet } from './api.js';

export const userService = {
  // Public-safe profile by username (for /u/:username share links)
  byUsername: (username) => apiGet(`/api/users/by-username/${encodeURIComponent(username)}`)
};

export default userService;
