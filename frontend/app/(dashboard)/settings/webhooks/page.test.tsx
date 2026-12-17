import { fireEvent, render, screen } from '@testing-library/react';
import WebhooksPage from './page';

jest.mock('../../../../lib/api/webhooks.api', () => ({
  webhooksApi: {
    list: jest.fn().mockResolvedValue([{ id: 'w1', url: 'https://a.example.com', secret: 'leaked', createdAt: '' }]),
    remove: jest.fn(),
  },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

describe('WebhooksPage', () => {
  it('lists endpoints without their secrets and confirms before deleting', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<WebhooksPage />);
    await screen.findByText('https://a.example.com');
    expect(screen.queryByText('leaked')).toBeNull();

    fireEvent.click(screen.getByText('Delete'));
    expect(confirm).toHaveBeenCalled();
  });
});
