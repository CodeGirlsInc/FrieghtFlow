import { fireEvent, render, screen } from '@testing-library/react';
import { FundEscrow } from './FundEscrow';

jest.mock('../../lib/api/payments.api', () => ({
  paymentApi: {
    getByShipmentId: jest.fn().mockResolvedValue(null),
    initiate: jest.fn().mockResolvedValue({ paymentId: 'p1', unsignedXdr: 'x' }),
    submit: jest.fn(),
  },
}));
jest.mock('../../lib/stellar-wallet', () => ({
  signWithWallet: jest.fn().mockRejectedValue(new Error('Signing was rejected in the wallet.')),
}));

describe('FundEscrow', () => {
  it('shows why signing failed', async () => {
    render(<FundEscrow shipmentId="s1" />);
    fireEvent.click(await screen.findByText('Fund escrow'));

    expect((await screen.findByRole('alert')).textContent).toContain('rejected');
  });
});
