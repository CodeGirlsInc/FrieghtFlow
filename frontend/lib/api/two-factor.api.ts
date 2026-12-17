import { apiClient } from './client';

export const twoFactorApi = {
  status: () => apiClient<{ enabled: boolean }>('/auth/2fa'),
  setEnabled: (enabled: boolean, password: string) =>
    apiClient<{ enabled: boolean }>(`/auth/2fa/${enabled ? 'enable' : 'disable'}`, {
      method: 'POST',
      body: JSON.stringify({ currentPassword: password }),
    }),
};
