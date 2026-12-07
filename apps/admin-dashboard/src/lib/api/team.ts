import type { MonitorKind, UserRole, UserStatus } from '@packages/shared-types';
import { ApiClient } from '../api';

export type { MonitorKind, UserRole, UserStatus };

export type ManageableTeamRole = 'MANAGER' | 'STAFF' | 'WAITER' | 'CASHIER' | 'MONITOR';

export interface TeamMemberDTO {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  monitorKind?: MonitorKind | string | null;
  avatarUrl?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface CreateTeamMemberPayload {
  email: string;
  displayName: string;
  role: ManageableTeamRole;
  password: string;
  monitorKind?: MonitorKind;
  avatarUrl?: string | null;
}

export interface UpdateTeamMemberPayload {
  displayName?: string;
  role?: ManageableTeamRole;
  monitorKind?: MonitorKind | null;
  avatarUrl?: string | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ApiResponse<T = any> {
  status: number;
  data: T;
}

export async function listTeam(): Promise<ApiResponse<TeamMemberDTO[]>> {
  return ApiClient.request('/v1/identity/users', {
    method: 'GET',
  });
}

export async function createTeamMember(
  data: CreateTeamMemberPayload
): Promise<ApiResponse<TeamMemberDTO>> {
  const payload: CreateTeamMemberPayload = {
    email: data.email,
    displayName: data.displayName,
    role: data.role,
    password: data.password,
    ...(data.role === 'MONITOR' && data.monitorKind
      ? { monitorKind: data.monitorKind }
      : {}),
    ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
  };

  return ApiClient.request('/v1/identity/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTeamMember(
  id: string,
  data: UpdateTeamMemberPayload
): Promise<ApiResponse<TeamMemberDTO>> {
  return ApiClient.request(`/v1/identity/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function setTeamMemberActive(
  id: string,
  active: boolean
): Promise<ApiResponse<TeamMemberDTO>> {
  const action = active ? 'enable' : 'disable';
  return ApiClient.request(`/v1/identity/users/${id}/${action}`, {
    method: 'POST',
  });
}

export async function resetTeamMemberPassword(
  id: string,
  password?: string
): Promise<ApiResponse<{ message?: string; password?: string }>> {
  return ApiClient.request(`/v1/identity/users/${id}/reset-password`, {
    method: 'POST',
    body: JSON.stringify(password ? { password } : {}),
  });
}

export async function changePassword(
  data: ChangePasswordPayload
): Promise<ApiResponse<{ message?: string }>> {
  return ApiClient.request('/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
