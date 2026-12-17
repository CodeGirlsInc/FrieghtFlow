import { fireEvent, render, screen } from '@testing-library/react';
import { AddressPicker } from './AddressPicker';

jest.mock('../../lib/api/addresses.api', () => ({
  addressesApi: { list: jest.fn().mockResolvedValue([{ id: 'a1', label: 'Depot' }]) },
  formatAddress: () => '1 Dock Road, Lagos, Nigeria',
}));

describe('AddressPicker', () => {
  it('passes the chosen address to the form', async () => {
    const onPick = jest.fn();
    render(<AddressPicker label="Saved origin" onPick={onPick} />);
    await screen.findByText('Depot');
    fireEvent.change(screen.getByLabelText('Saved origin'), { target: { value: 'a1' } });

    expect(onPick).toHaveBeenCalledWith('1 Dock Road, Lagos, Nigeria');
  });
});
