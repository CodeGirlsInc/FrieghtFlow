import { JwtService } from '@nestjs/jwt';
import { Keypair } from '@stellar/stellar-sdk';
import { createHash } from 'crypto';
import { WalletLinkService } from './wallet-link.service';

describe('WalletLinkService', () => {
  const users = {
    update: jest.fn(),
    findOne: jest.fn().mockResolvedValue({ id: 'u1' }),
  };
  const service = new WalletLinkService(
    new JwtService({}),
    { get: () => 'test-secret' } as never,
    users as never,
  );
  const wallet = Keypair.random();
  const sign = (keypair: Keypair, message: string) =>
    keypair
      .sign(createHash('sha256').update(`Stellar Signed Message:\n${message}`).digest())
      .toString('base64');

  it('saves the address only for a signature from that wallet', async () => {
    const { token, message } = await service.createChallenge('u1', wallet.publicKey());

    await expect(service.verify('u1', token, sign(Keypair.random(), message))).rejects.toThrow('invalid');
    expect(users.update).not.toHaveBeenCalled();

    await service.verify('u1', token, sign(wallet, message));
    expect(users.update).toHaveBeenCalledWith('u1', { walletAddress: wallet.publicKey() });
  });
});
