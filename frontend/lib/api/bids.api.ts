import { apiClient } from './client';

export interface Bid {
  id: string;
  shipmentId: string;
  carrierId: string;
  carrier?: { firstName: string; lastName: string };
  proposedPrice: number;
  message: string | null;
  status: string;
  createdAt: string;
}

export const bidsApi = {
  submit(shipmentId: string, payload: { proposedPrice: number; message?: string }): Promise<Bid> {
    return apiClient(`/shipments/${shipmentId}/bids`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async list(shipmentId: string): Promise<Bid[]> {
    const res = await apiClient<Bid[] | { data: Bid[] }>(`/shipments/${shipmentId}/bids`);
    return Array.isArray(res) ? res : (res.data ?? []);
  },
  accept(shipmentId: string, bidId: string): Promise<unknown> {
    return apiClient(`/shipments/${shipmentId}/bids/${bidId}/accept`, { method: 'PATCH' });
  },
  withdraw(shipmentId: string, bidId: string): Promise<unknown> {
    return apiClient(`/shipments/${shipmentId}/bids/${bidId}/withdraw`, { method: 'PATCH' });
  },
};
