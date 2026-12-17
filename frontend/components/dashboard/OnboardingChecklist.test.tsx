import { render, screen } from '@testing-library/react';
import OnboardingChecklist from './OnboardingChecklist';

jest.mock('../../stores/auth.store', () => {
  const state = { user: { role: 'shipper', isEmailVerified: true, walletAddress: null } };
  return { useAuthStore: () => state };
});
jest.mock('../../lib/api/shipment.api', () => ({
  shipmentApi: { list: jest.fn().mockResolvedValue({ total: 0, data: [] }) },
}));
jest.mock('../../lib/api/carrier-certifications.api', () => ({
  carrierCertificationsApi: { listMine: jest.fn() },
}));

describe('OnboardingChecklist', () => {
  it('derives the steps from the signed-in user and shipment count', async () => {
    render(<OnboardingChecklist />);

    expect(await screen.findByText('Get started: 1/3 complete')).toBeTruthy();
    expect(screen.getByText('Create your first shipment')).toBeTruthy();
  });
});
