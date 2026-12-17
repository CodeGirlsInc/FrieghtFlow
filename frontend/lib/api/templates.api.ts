import { apiClient } from './client';

export interface TemplateFields {
  origin: string;
  destination: string;
  cargoDescription: string;
  weightKg: number;
  price: number;
  currency?: string;
}

export type ShipmentTemplate = TemplateFields & { id: string; name: string };

export const templatesApi = {
  list(): Promise<ShipmentTemplate[]> {
    return apiClient('/shipments/templates');
  },
  create(payload: TemplateFields & { name: string }): Promise<ShipmentTemplate> {
    return apiClient('/shipments/templates', { method: 'POST', body: JSON.stringify(payload) });
  },
  remove(id: string): Promise<void> {
    return apiClient(`/shipments/templates/${id}`, { method: 'DELETE' });
  },
};
