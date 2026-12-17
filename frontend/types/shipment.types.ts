import { User } from './auth.types';

export enum ShipmentStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  IN_TRANSIT = 'in_transit',
  DELIVERED = 'delivered',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  DISPUTED = 'disputed',
}

export interface Shipment {
  id: string;
  trackingNumber: string;
  shipperId: string;
  shipper: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'>;
  carrierId: string | null;
  carrier: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'> | null;
  origin: string;
  destination: string;
  cargoDescription: string;
  weightKg: number;
  volumeCbm: number | null;
  price: number;
  currency: string;
  status: ShipmentStatus;
  isInsured?: boolean;
  insurancePremium?: number | null;
  listedPrice?: number | null;
  cancellationFee?: number | null;
  notes: string | null;
  pickupDate: string | null;
  estimatedDeliveryDate: string | null;
  actualDeliveryDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentStatusHistory {
  id: string;
  shipmentId: string;
  fromStatus: ShipmentStatus | null;
  toStatus: ShipmentStatus;
  changedById: string;
  /**
   * Optional/nullable on purpose. The backend column is `nullable: false`, but
   * `ShipmentStatusHistory.changedBy` is declared `eager: false`, so any query
   * that forgets `relations: ['changedBy']` (or any DTO/serializer that
   * projects a subset of the entity) legitimately returns an entry with no
   * `changedBy` key at all. Callers must handle the automated/system
   * transition case rather than trusting the relation to be there.
   */
  changedBy?: Pick<User, 'id' | 'firstName' | 'lastName'> | null;
  reason: string | null;
  changedAt: string;
}

export interface PublicTrackingEvent {
  status: ShipmentStatus;
  changedAt: string;
}

export interface PublicShipmentTracking {
  trackingNumber: string;
  status: ShipmentStatus;
  origin: string;
  destination: string;
  pickupDate: string | null;
  estimatedDeliveryDate: string | null;
  actualDeliveryDate: string | null;
  updatedAt: string;
  timeline: PublicTrackingEvent[];
}

export interface CreateShipmentPayload {
  origin: string;
  destination: string;
  cargoDescription: string;
  weightKg: number;
  volumeCbm?: number;
  price: number;
  currency?: string;
  notes?: string;
  pickupDate?: string;
  estimatedDeliveryDate?: string;
  isInsured?: boolean;
}

export interface QueryShipmentParams {
  status?: ShipmentStatus;
  origin?: string;
  destination?: string;
  cargoCategory?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  limit?: number;
}

export interface PaginatedShipments {
  data: Shipment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
