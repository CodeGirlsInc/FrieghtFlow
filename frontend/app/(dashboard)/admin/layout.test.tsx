import { render, screen } from '@testing-library/react';
import AdminLayout from './layout';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
jest.mock('../../../stores/auth.store', () => ({
  useAuthStore: () => ({ user: { role: 'carrier' }, fetchCurrentUser: jest.fn() }),
}));

describe('AdminLayout', () => {
  it('redirects a carrier without mounting the admin page', () => {
    const Page = jest.fn(() => <p>secret</p>);
    render(<AdminLayout><Page /></AdminLayout>);

    expect(Page).not.toHaveBeenCalled();
    expect(screen.queryByText('secret')).toBeNull();
    expect(replace).toHaveBeenCalledWith('/dashboard');
  });
});
