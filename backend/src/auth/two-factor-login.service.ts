import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { MailerService } from '@nestjs-modules/mailer';
import { User } from '../users/entities/user.entity';
import { TwoFactorService } from './two-factor.service';

export interface TwoFactorChallenge {
  status: '2fa_required';
  challengeToken: string;
}

const CHALLENGE_PURPOSE = '2fa_challenge';
const CHALLENGE_TTL = '5m';
const MAX_ATTEMPTS = 5;

@Injectable()
export class TwoFactorLoginService {
  // Per-instance counter; a multi-instance deployment needs a shared store.
  private readonly attempts = new Map<string, number>();

  constructor(
    private readonly twoFactorService: TwoFactorService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailerService: MailerService,
  ) {}

  /** Returns a challenge (and emails an OTP) when the user has 2FA enabled. */
  async challengeIfRequired(user: User): Promise<TwoFactorChallenge | null> {
    if (!(await this.twoFactorService.isEnabled(user.id))) return null;

    const code = await this.twoFactorService.generateOtp(user.id);
    await this.mailerService.sendMail({
      to: user.email,
      subject: 'Your FreightFlow verification code',
      html: `<p>Your verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
    });

    // Signed with the refresh secret so it can never pass as an access token.
    const challengeToken = await this.jwtService.signAsync(
      { sub: user.id, purpose: CHALLENGE_PURPOSE },
      {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: CHALLENGE_TTL,
      },
    );
    return { status: '2fa_required', challengeToken };
  }

  /** Verifies the challenge and OTP; returns the user id on success. */
  async verify(challengeToken: string, code: string): Promise<string> {
    let payload: { sub: string; purpose?: string };
    try {
      payload = await this.jwtService.verifyAsync(challengeToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired challenge');
    }
    if (payload.purpose !== CHALLENGE_PURPOSE) {
      throw new UnauthorizedException('Invalid or expired challenge');
    }

    const used = this.attempts.get(payload.sub) ?? 0;
    if (used >= MAX_ATTEMPTS) {
      throw new UnauthorizedException('Too many attempts. Log in again.');
    }
    this.attempts.set(payload.sub, used + 1);

    await this.twoFactorService.verifyOtp(payload.sub, code);
    this.attempts.delete(payload.sub);
    return payload.sub;
  }
}
