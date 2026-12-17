import { apiClient } from './client';
import {
  Shipment,
  ShipmentStatusHistory,
  CreateShipmentPayload,
  QueryShipmentParams,
  PaginatedShipments,
  ShipmentStatus,
  PublicShipmentTracking,
} from '../../types/shipment.types';

export interface EtaEstimatePayload {
  origin: string;
  destination: string;
  weightKg: number;
}

export interface EtaEstimate {
  estimatedTransitDays: number;
  estimatedDeliveryDate: string;
  originZone: string;
  destinationZone: string;
}

function buildQuery(params: QueryShipmentParams): string {
  const q = new URLSearchParams();
  if (params.status) q.set('status', params.status);
  if (params.origin) q.set('origin', params.origin);
  if (params.destination) q.set('destination', params.destination);
  if (params.cargoCategory) q.set('cargoCategory', params.cargoCategory);
  // `!= null` so a legitimate min/max of 0 is still serialised.
  if (params.minPrice != null) q.set('minPrice', String(params.minPrice));
  if (params.maxPrice != null) q.set('maxPrice', String(params.maxPrice));
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const str = q.toString();
  return str ? `?${str}` : '';
}

export const shipmentApi = {
  create(payload: CreateShipmentPayload): Promise<Shipment> {
    return apiClient('/shipments', { method: 'POST', body: JSON.stringify(payload) });
  },

  createBatch(shipments: CreateShipmentPayload[]): Promise<{
    succeeded: number;
    failed: number;
    items: { index: number; success: boolean; id?: string; error?: string }[];
  }> {
    return apiClient('/shipments/batch', { method: 'POST', body: JSON.stringify({ shipments }) });
  },

  estimateEta(payload: EtaEstimatePayload): Promise<EtaEstimate> {
    return apiClient('/shipments/eta/estimate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  list(params: QueryShipmentParams = {}): Promise<PaginatedShipments> {
    return apiClient(`/shipments${buildQuery(params)}`);
  },

  marketplace(params: QueryShipmentParams = {}): Promise<PaginatedShipments> {
    return apiClient(`/shipments/marketplace${buildQuery(params)}`);
  },

  getById(id: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}`);
  },

  track(trackingNumber: string): Promise<PublicShipmentTracking> {
    return apiClient(`/shipments/track/${trackingNumber}`);
  },

  getHistory(id: string): Promise<ShipmentStatusHistory[]> {
    return apiClient(`/shipments/${id}/history`);
  },

  accept(id: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/accept`, { method: 'PATCH' });
  },

  pickup(id: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/pickup`, { method: 'PATCH' });
  },

  markDelivered(id: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/deliver`, { method: 'PATCH' });
  },

  confirmDelivery(id: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/confirm-delivery`, { method: 'PATCH' });
  },

  cancel(id: string, reason?: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    });
  },

  raiseDispute(id: string, reason: string): Promise<Shipment> {
    return apiClient(`/shipments/${id}/dispute`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    });
  },

  resolveDispute(
    id: string,
    resolution: ShipmentStatus.COMPLETED | ShipmentStatus.CANCELLED,
    reason: string,
  ): Promise<Shipment> {
    return apiClient(`/shipments/${id}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({ resolution, reason }),
    });
  },
};
