import { apiClient } from './client';

export interface Address {
  id: string;
  label: string;
  address: string;
  city: string;
  country: string;
}

export type AddressInput = Omit<Address, 'id'>;

export const formatAddress = (a: Address): string => [a.address, a.city, a.country].join(', ').slice(0, 255);

export const addressesApi = {
  list: () => apiClient<Address[]>('/addresses'),
  create: (payload: AddressInput) => apiClient<Address>('/addresses', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: AddressInput) =>
    apiClient<Address>(`/addresses/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  remove: (id: string) => apiClient<void>(`/addresses/${id}`, { method: 'DELETE' }),
};
