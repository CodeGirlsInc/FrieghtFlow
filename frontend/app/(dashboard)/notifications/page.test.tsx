import { fireEvent, render, screen } from '@testing-library/react';
import NotificationsPage from './page';
import { inboxApi } from '../../../lib/api/inbox.api';

jest.mock('../../../lib/api/inbox.api', () => ({
  inboxApi: {
    list: jest.fn().mockResolvedValue({
      data: [{ id: 'n1', message: 'Shipment delivered', data: null, readAt: null, createdAt: '2026-01-01' }],
      totalPages: 1,
    }),
    markRead: jest.fn().mockResolvedValue(undefined),
    markAllRead: jest.fn(),
  },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

describe('NotificationsPage', () => {
  it('marks one notification read', async () => {
    render(<NotificationsPage />);
    fireEvent.click(await screen.findByText('Mark read'));

    expect(inboxApi.markRead).toHaveBeenCalledWith('n1');
  });
});
