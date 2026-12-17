import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ProfilePage from './page';
import { useAuthStore } from '../../../stores/auth.store';
import { updateProfile } from '../../../lib/api/auth.api';
import { linkWallet } from '../../../lib/wallet-link';
import { reviewsApi } from '../../../lib/api/reviews.api';
import type { User } from '../../../types/auth.types';

jest.mock('../../../lib/api/auth.api', () => ({
  updateProfile: jest.fn(),
}));
jest.mock('../../../lib/api/reviews.api', () => ({
  reviewsApi: { getAverageRating: jest.fn() },
}));
jest.mock('../../../lib/wallet-link', () => ({ linkWallet: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockLinkWallet = linkWallet as jest.Mock;
const mockUpdateProfile = updateProfile as jest.Mock;
const mockGetAverageRating = reviewsApi.getAverageRating as jest.MockedFunction<
  typeof reviewsApi.getAverageRating
>;

const user: User = {
  id: 'u-1',
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
  role: 'shipper',
  isEmailVerified: true,
  isActive: true,
  walletAddress: null,
  verificationToken: null,
  verificationTokenExpiry: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  act(() => {
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
  });
  mockUpdateProfile.mockResolvedValue(user);
  mockGetAverageRating.mockResolvedValue({ averageRating: 4.5, totalReviews: 2 });
});

describe('/profile — the canonical profile editor', () => {
  it('is the single place to edit name and wallet, alongside read-only account details', () => {
    render(<ProfilePage />);

    // Editable
    expect(screen.getByLabelText('First name')).toHaveValue('Jane');
    expect(screen.getByLabelText('Last name')).toHaveValue('Doe');
    expect(screen.getByRole('button', { name: /Connect wallet/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeInTheDocument();

    // Read-only identity
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByText('shipper')).toBeInTheDocument();
  });

  it('shows the current user’s received average rating and review count', async () => {
    render(<ProfilePage />);

    expect(await screen.findByText('4.5 / 5')).toBeInTheDocument();
    expect(screen.getByText('· 2 reviews')).toBeInTheDocument();
    expect(mockGetAverageRating).toHaveBeenCalledWith(user.id);
  });

  it('links a wallet through the wallet flow, not a text field', async () => {
    mockLinkWallet.mockResolvedValue({ ...user, walletAddress: 'GLINKED' });
    render(<ProfilePage />);

    expect(screen.queryByLabelText(/Stellar wallet address/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Connect wallet/i }));

    expect(await screen.findByText('GLINKED')).toBeInTheDocument();
  });

  it('saves names without sending a wallet address', async () => {
    render(<ProfilePage />);

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Janet' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: 'Janet', lastName: 'Doe' }),
    );
  });
});
