import { fireEvent, render, screen } from '@testing-library/react';
import { TwoFactorStep } from './TwoFactorStep';

jest.mock('../../lib/api/auth.api', () => ({ verifyTwoFactor: jest.fn() }));
jest.mock('../../stores/auth.store', () => ({ useAuthStore: { getState: jest.fn() } }));

describe('TwoFactorStep', () => {
  it('only allows submitting a 6-digit code', () => {
    render(<TwoFactorStep challengeToken="c" onVerified={jest.fn()} />);
    const button = screen.getByText('Verify').closest('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Sign-in code'), { target: { value: '123456' } });
    expect(button.disabled).toBe(false);
  });
});
