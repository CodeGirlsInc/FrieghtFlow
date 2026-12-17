import { apiClient } from './client';
import { Payment, PaymentStatus } from '../../types/payment.types';

export const paymentApi = {
  getByShipmentId(shipmentId: string): Promise<Payment | null> {
    return apiClient<{ payment: Payment | null }>(
      `/shipments/${shipmentId}/payment`,
    ).then((data) => data.payment);
  },
  initiate(shipmentId: string): Promise<{ paymentId: string; unsignedXdr: string }> {
    return apiClient(`/shipments/${shipmentId}/payment`, { method: 'POST' });
  },
  submit(shipmentId: string, paymentId: string, signedXdr: string): Promise<unknown> {
    return apiClient(`/shipments/${shipmentId}/payment/${paymentId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ signedXdr }),
    });
  },
};
