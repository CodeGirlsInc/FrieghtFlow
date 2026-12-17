import { apiClient } from './client';

export interface AuditEntry {
  id: string;
  action: string;
  adminId: string | null;
  admin: { firstName: string; lastName: string; email: string } | null;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
}

export const auditApi = {
  list(params: { action?: string; adminId?: string; page?: number }) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && query.set(k, String(v)));
    return apiClient<{ data: AuditEntry[]; total: number; totalPages: number }>(`/admin/audit-logs?${query}`);
  },
};
