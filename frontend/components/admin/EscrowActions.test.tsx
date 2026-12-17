import { fireEvent, render, screen } from '@testing-library/react';
import { EscrowActions } from './EscrowActions';
import { adminApi } from '../../lib/api/admin.api';

jest.mock('../../lib/api/admin.api', () => ({ adminApi: { releaseEscrow: jest.fn(), refundEscrow: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('EscrowActions', () => {
  it('requires a reason before releasing', () => {
    render(<EscrowActions shipmentId="s1" onDone={jest.fn()} />);
    fireEvent.click(screen.getByText('Release escrow'));
    fireEvent.click(screen.getByText('Confirm'));
    expect(adminApi.releaseEscrow).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'verified delivery' } });
    fireEvent.click(screen.getByText('Confirm'));
    expect(adminApi.releaseEscrow).toHaveBeenCalledWith('s1', 'verified delivery');
  });
});
