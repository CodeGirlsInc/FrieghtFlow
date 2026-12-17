import { getNetworkDetails, requestAccess, signTransaction } from '@stellar/freighter-api';

const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';

/** Signs an unsigned funding transaction with Freighter. */
export async function signWithWallet(unsignedXdr: string): Promise<string> {
  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error('No Stellar wallet available. Install or unlock Freighter and allow access.');
  }
  const network = await getNetworkDetails();
  if (network.networkPassphrase !== NETWORK_PASSPHRASE) {
    throw new Error('Your wallet is on the wrong Stellar network.');
  }
  const signed = await signTransaction(unsignedXdr, {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: access.address,
  });
  if (signed.error || !signed.signedTxXdr) throw new Error('Signing was rejected in the wallet.');
  return signed.signedTxXdr;
}
