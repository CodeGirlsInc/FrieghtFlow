import { apiClient } from './client';

export interface CurrencyEarnings {
  currency: string;
  lifetimeEarnings: number;
  currentMonthEarnings: number;
}

export interface CarrierMetrics {
  totalCompleted: number;
  onTimeRate: number;
  cancellationRate: number;
}

export const carriersApi = {
  earnings(): Promise<{ byCurrency: CurrencyEarnings[] }> {
    return apiClient('/carriers/me/earnings');
  },
  metrics(): Promise<CarrierMetrics> {
    return apiClient('/carriers/me/metrics');
  },
};
