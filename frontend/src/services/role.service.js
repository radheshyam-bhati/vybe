import { apiGet, apiPost, apiPut, apiDelete } from './api.js';

/** Group roles: custom roles with permission bitmasks and member assignment. */
export const roleService = {
  list: (groupId) => apiGet(`/api/groups/${groupId}/roles`),
  create: (groupId, { name, color, permissions = 0, sortOrder = 0 } = {}) =>
    apiPost(`/api/groups/${groupId}/roles`, { name, color, permissions, sortOrder }),
  update: (groupId, roleId, data) => apiPut(`/api/groups/${groupId}/roles/${roleId}`, data),
  remove: (groupId, roleId) => apiDelete(`/api/groups/${groupId}/roles/${roleId}`),
  assign: (groupId, userId, roleId) =>
    apiPut(`/api/groups/${groupId}/roles/members/${userId}`, { roleId })
};

export default roleService;
