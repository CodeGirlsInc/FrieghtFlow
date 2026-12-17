import { fireEvent, render, screen } from '@testing-library/react';
import { BidForm } from './BidForm';
import { bidsApi } from '../../lib/api/bids.api';

jest.mock('../../lib/api/bids.api', () => ({ bidsApi: { submit: jest.fn(), withdraw: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('BidForm', () => {
  it('rejects an invalid price before calling the API', () => {
    render(<BidForm shipmentId="s1" label="Lagos to Abuja" />);
    fireEvent.click(screen.getByText('Place bid'));

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(bidsApi.submit).not.toHaveBeenCalled();
  });
});
