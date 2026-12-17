import { apiClient } from './client';

export interface Webhook {
  id: string;
  url: string;
  createdAt: string;
}

export const webhooksApi = {
  list: () => apiClient<Webhook[]>('/webhooks'),
  create: (payload: { url: string; secret: string }) =>
    apiClient<Webhook>('/webhooks', { method: 'POST', body: JSON.stringify(payload) }),
  remove: (id: string) => apiClient<void>(`/webhooks/${id}`, { method: 'DELETE' }),
};
