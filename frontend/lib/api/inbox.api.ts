import { apiClient } from './client';

export interface InboxItem {
  id: string;
  type: string;
  message: string;
  data: { shipmentId?: string } | null;
  readAt: string | null;
  createdAt: string;
}

export const inboxApi = {
  list: (page = 1) =>
    apiClient<{ data: InboxItem[]; unread: number; totalPages: number }>(`/notifications?page=${page}`),
  markRead: (id: string) => apiClient<void>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => apiClient<void>('/notifications/read-all', { method: 'PATCH' }),
};
