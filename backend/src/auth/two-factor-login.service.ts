import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { MailerService } from '@nestjs-modules/mailer';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { TwoFactorService } from './two-factor.service';

@Injectable()
export class TwoFactorLoginService {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailerService: MailerService,
    private readonly usersService: UsersService,
  ) {}

  /** Returns a challenge instead of a session when the user has 2FA on. */
  async challengeIfEnabled(user: User) {
    if (!(await this.twoFactor.isEnabled(user.id))) return null;

    const code = await this.twoFactor.generateOtp(user.id);
    await this.mailerService.sendMail({
      to: user.email,
      subject: 'Your FreightFlow sign-in code',
      html: `<p>Your sign-in code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
    });
    const challengeToken = await this.jwtService.signAsync(
      { sub: user.id },
      { secret: this.challengeSecret(), expiresIn: '10m' },
    );
    return { twoFactorRequired: true as const, challengeToken };
  }

  async verify(challengeToken: string, code: string): Promise<User> {
    let sub: string;
    try {
      ({ sub } = await this.jwtService.verifyAsync<{ sub: string }>(challengeToken, {
        secret: this.challengeSecret(),
      }));
    } catch {
      throw new UnauthorizedException('Sign-in challenge expired');
    }
    await this.twoFactor.verifyOtp(sub, code);
    return this.usersService.findOne(sub);
  }

  async setEnabled(user: User, password: string, enabled: boolean) {
    const record = await this.usersService.findByEmail(user.email);
    if (!record || !(await this.usersService.verifyPassword(password, record.passwordHash))) {
      throw new UnauthorizedException('Password is incorrect');
    }
    if (enabled) await this.twoFactor.enable(user.id);
    else await this.twoFactor.disable(user.id);
    return { enabled };
  }

  async status(userId: string) {
    return { enabled: await this.twoFactor.isEnabled(userId) };
  }

  // Distinct from JWT_SECRET so a challenge can never be used as an access token.
  private challengeSecret(): string {
    return `${this.configService.get<string>('JWT_SECRET')}:2fa`;
  }
}
