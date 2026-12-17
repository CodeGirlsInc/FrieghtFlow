import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Keypair } from '@stellar/stellar-sdk';
import { createHash, randomBytes } from 'crypto';
import { UsersService } from '../users/users.service';

interface Challenge {
  sub: string;
  address: string;
  message: string;
}

@Injectable()
export class WalletLinkService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
  ) {}

  async createChallenge(userId: string, address: string) {
    const message = `FreightFlow wallet link\nAccount: ${userId}\nNonce: ${randomBytes(16).toString('hex')}`;
    const token = await this.jwtService.signAsync(
      { sub: userId, address, message },
      { secret: this.secret(), expiresIn: '5m' },
    );
    return { message, token };
  }

  async verify(userId: string, token: string, signature: string) {
    let challenge: Challenge;
    try {
      challenge = await this.jwtService.verifyAsync<Challenge>(token, { secret: this.secret() });
    } catch {
      throw new BadRequestException('Wallet challenge expired');
    }
    // SEP-53: ed25519 over SHA-256 of the prefixed message.
    const digest = createHash('sha256')
      .update(`Stellar Signed Message:\n${challenge.message}`)
      .digest();
    const valid =
      challenge.sub === userId &&
      Keypair.fromPublicKey(challenge.address).verify(digest, Buffer.from(signature, 'base64'));
    if (!valid) throw new BadRequestException('Wallet signature is invalid');

    await this.usersService.update(userId, { walletAddress: challenge.address });
    const user = await this.usersService.findOne(userId);
    const { passwordHash: _ph, refreshToken: _rt, ...safeUser } = user;
    return safeUser;
  }

  private secret(): string {
    return `${this.configService.get<string>('JWT_SECRET')}:wallet`;
  }
}
