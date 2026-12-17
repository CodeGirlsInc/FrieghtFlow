import { render, screen } from '@testing-library/react';
import { EarningsPanel } from './earnings-panel';

jest.mock('../../lib/api/carriers.api', () => ({
  carriersApi: {
    earnings: jest.fn().mockResolvedValue({ byCurrency: [] }),
    metrics: jest.fn().mockResolvedValue({ totalCompleted: 3, onTimeRate: 0.5, cancellationRate: 0 }),
  },
}));

describe('EarningsPanel', () => {
  it('shows server-computed metrics', async () => {
    render(<EarningsPanel />);

    expect(await screen.findByText(/3 completed · 50% on time/)).toBeTruthy();
  });
});
