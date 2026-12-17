import { requestAccess, signMessage } from '@stellar/freighter-api';
import { apiClient } from './api/client';
import type { User } from '../types/auth.types';

/** Proves ownership of the Freighter account and saves it to the profile. */
export async function linkWallet(): Promise<User> {
  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error('No Stellar wallet available. Install or unlock Freighter and allow access.');
  }
  const { message, token } = await apiClient<{ message: string; token: string }>('/auth/wallet/challenge', {
    method: 'POST',
    body: JSON.stringify({ address: access.address }),
  });
  const signed = await signMessage(message, { address: access.address });
  if (signed.error || !signed.signedMessage) throw new Error('Signing was rejected in the wallet.');
  const signature =
    typeof signed.signedMessage === 'string'
      ? signed.signedMessage
      : btoa(String.fromCharCode(...new Uint8Array(signed.signedMessage)));
  return apiClient<User>('/auth/wallet/verify', { method: 'POST', body: JSON.stringify({ token, signature }) });
}
