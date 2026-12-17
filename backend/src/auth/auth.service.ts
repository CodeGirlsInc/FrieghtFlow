import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { MailerService } from '@nestjs-modules/mailer';
import * as bcrypt from 'bcrypt';
import { randomUUID as uuidv4 } from 'crypto';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User } from '../users/entities/user.entity';
import { JwtPayload } from './strategies/jwt.strategy';
import { RefreshSessionService } from './refresh-session.service';
import {
  TwoFactorChallenge,
  TwoFactorLoginService,
} from './two-factor-login.service';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: Omit<User, 'passwordHash' | 'refreshToken'>;
  accessToken: string;
  refreshToken: string;
}

// Hash of a throwaway password, compared against when the email is unknown so
// that "no such account" and "wrong password" cost the same bcrypt work.
const TIMING_EQUALISATION_HASH = bcrypt.hashSync(
  'timing-equalisation-password',
  12,
);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly refreshInFlight = new Map<string, Promise<AuthResponse>>();

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailerService: MailerService,
    private readonly refreshSessions: RefreshSessionService,
    private readonly twoFactorLogin: TwoFactorLoginService,
  ) {}

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      await this.usersService.verifyPassword(
        password,
        TIMING_EQUALISATION_HASH,
      );
      return null;
    }
    const isMatch = await this.usersService.verifyPassword(
      password,
      user.passwordHash,
    );
    if (!isMatch) return null;
    return user;
  }

  async register(registerDto: RegisterDto): Promise<AuthResponse> {
    const user = await this.usersService.create({
      email: registerDto.email,
      password: registerDto.password,
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      role: registerDto.role,
    });

    const verificationToken = uuidv4();
    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    await this.usersService.updateVerificationToken(
      user.id,
      verificationToken,
      expiry,
    );

    try {
      await this.sendVerificationEmail(user, verificationToken);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to send verification email to ${user.email}: ${message}`,
      );
    }

    const tokens = await this.generateTokens(user);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);
    await this.refreshSessions.create(user.id, tokens.refreshToken);

    return this.buildAuthResponse(user, tokens);
  }

  async login(user: User): Promise<AuthResponse | TwoFactorChallenge> {
    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }
    const challenge = await this.twoFactorLogin.challengeIfRequired(user);
    if (challenge) return challenge;
    return this.issueSession(user);
  }

  async completeTwoFactorLogin(
    challengeToken: string,
    code: string,
  ): Promise<AuthResponse> {
    const userId = await this.twoFactorLogin.verify(challengeToken, code);
    const user = await this.usersService.findOne(userId);
    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }
    return this.issueSession(user);
  }

  private async issueSession(user: User): Promise<AuthResponse> {
    const tokens = await this.generateTokens(user);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);
    await this.refreshSessions.create(user.id, tokens.refreshToken);
    return this.buildAuthResponse(user, tokens);
  }

  async refresh(
    userId: string,
    rawRefreshToken: string,
  ): Promise<AuthResponse> {
    const cacheKey = `${userId}:${rawRefreshToken}`;
    const inflight = this.refreshInFlight.get(cacheKey);
    if (inflight) {
      return inflight;
    }

    const work = (async () => {
      const session = await this.refreshSessions.findActive(
        userId,
        rawRefreshToken,
      );
      if (session) {
        const sessionUser = await this.usersService.findOne(userId);
        if (!sessionUser.isActive) {
          throw new UnauthorizedException('Invalid refresh token');
        }
        const rotated = await this.generateTokens(sessionUser);
        const ok = await this.refreshSessions.rotate(
          session,
          rotated.refreshToken,
        );
        if (!ok) {
          throw new UnauthorizedException('Invalid refresh token');
        }
        return this.buildAuthResponse(sessionUser, rotated);
      }
      const baseUser = await this.usersService.findOne(userId);
      if (!baseUser) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      const user = await this.usersService.findByEmail(baseUser.email);

      if (!user || !user.isActive || !user.refreshToken) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const isValid = await bcrypt.compare(rawRefreshToken, user.refreshToken);
      if (!isValid) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const tokens = await this.generateTokens(user);
      // Compare-and-set: only one instance can rotate this token hash.
      await this.usersService.updateRefreshToken(
        user.id,
        tokens.refreshToken,
        user.refreshToken,
      );
      return this.buildAuthResponse(user, tokens);
    })();

    this.refreshInFlight.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.refreshInFlight.delete(cacheKey);
    }
  }

  async logout(userId: string, refreshToken?: string): Promise<void> {
    await this.usersService.updateRefreshToken(userId, null);
    if (refreshToken) {
      await this.refreshSessions.revokeByToken(userId, refreshToken);
    } else {
      await this.refreshSessions.revokeAll(userId);
    }
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const user = await this.usersService.findByVerificationToken(token);
    if (!user) {
      throw new BadRequestException('Invalid or expired verification token');
    }
    if (
      !user.verificationTokenExpiry ||
      user.verificationTokenExpiry < new Date()
    ) {
      throw new BadRequestException('Verification token has expired');
    }
    await this.usersService.markEmailVerified(user.id);
    return { message: 'Email verified successfully' };
  }

  async resendVerificationEmail(userId: string): Promise<{ message: string }> {
    const user = await this.usersService.findOne(userId);
    if (user.isEmailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    const token = uuidv4();
    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await this.usersService.updateVerificationToken(user.id, token, expiry);

    try {
      await this.sendVerificationEmail(user, token);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to resend verification email to ${user.email}: ${message}`,
      );
      throw new BadRequestException(
        'Could not send verification email. Please try again.',
      );
    }

    return { message: 'Verification email sent. Please check your inbox.' };
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(email);
    // Always return the same message to avoid email enumeration
    if (!user) {
      return {
        message: 'If that email is registered, a reset link has been sent.',
      };
    }

    const resetToken = uuidv4();
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await this.usersService.setResetToken(user.id, resetToken, expiry);

    try {
      await this.sendPasswordResetEmail(user, resetToken);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to send password reset email to ${user.email}: ${message}`,
      );
    }

    return {
      message: 'If that email is registered, a reset link has been sent.',
    };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.usersService.findByResetToken(token);
    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }
    if (!user.resetPasswordExpiry || user.resetPasswordExpiry < new Date()) {
      throw new BadRequestException('Reset token has expired');
    }

    await this.usersService.update(user.id, { password: newPassword });
    await this.usersService.clearResetToken(user.id);
    // Invalidate any existing sessions
    await this.usersService.updateRefreshToken(user.id, null);
    await this.refreshSessions.revokeAll(user.id);

    return {
      message:
        'Password reset successfully. Please log in with your new password.',
    };
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<Omit<User, 'passwordHash' | 'refreshToken'>> {
    // A new address needs a signature (POST /auth/wallet/verify); null unlinks.
    if (dto.walletAddress) {
      throw new BadRequestException('Connect your wallet to set a wallet address');
    }
    await this.usersService.update(userId, dto);
    const updated = await this.usersService.findOne(userId);
    const { passwordHash: _ph, refreshToken: _rt, ...safeUser } = updated;
    return safeUser;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(
      (await this.usersService.findOne(userId)).email,
    );
    if (!user) throw new UnauthorizedException('User not found');

    const isValid = await this.usersService.verifyPassword(
      currentPassword,
      user.passwordHash,
    );
    if (!isValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    await this.usersService.update(userId, { password: newPassword });
    // Invalidate all existing sessions so other devices are logged out
    await this.usersService.updateRefreshToken(userId, null);
    await this.refreshSessions.revokeAll(userId);

    return { message: 'Password changed successfully. Please log in again.' };
  }

  private getPublicFrontendUrl(): string {
    const publicUrl = this.configService.get<string>('APP_PUBLIC_URL');
    if (publicUrl) {
      return publicUrl.replace(/\/$/, '');
    }

    const frontendUrl = this.configService.get<string>(
      'FRONTEND_URL',
      'http://localhost:3000',
    );
    const firstOrigin = frontendUrl
      .split(',')
      .map((origin) => origin.trim())
      .find(Boolean);

    return (firstOrigin ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  async sendPasswordResetEmail(user: User, token: string): Promise<void> {
    const resetUrl = `${this.getPublicFrontendUrl()}/reset-password?token=${token}`;

    await this.mailerService.sendMail({
      to: user.email,
      subject: 'Reset your FreightFlow password',
      html: `
        <h1>Password Reset Request</h1>
        <p>Hi ${user.firstName},</p>
        <p>We received a request to reset your FreightFlow password. Click the button below to set a new password:</p>
        <a href="${resetUrl}" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;margin:16px 0;">
          Reset Password
        </a>
        <p>This link expires in <strong>1 hour</strong>.</p>
        <p>If you didn't request a password reset, you can safely ignore this email. Your password will not be changed.</p>
      `,
    });
  }

  async sendVerificationEmail(user: User, token: string): Promise<void> {
    const verifyUrl = `${this.getPublicFrontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;

    await this.mailerService.sendMail({
      to: user.email,
      subject: 'Verify your FreightFlow account',
      html: `
        <h1>Welcome to FreightFlow, ${user.firstName}!</h1>
        <p>Please verify your email address by clicking the link below:</p>
        <a href="${verifyUrl}" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;">
          Verify Email
        </a>
        <p>This link expires in 24 hours.</p>
        <p>If you didn't create an account, you can safely ignore this email.</p>
      `,
    });
  }

  private async generateTokens(user: User): Promise<AuthTokens> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('JWT_SECRET'),
        issuer: this.configService.get<string>('JWT_TOKEN_ISSUER', 'freightflow'),
        audience: this.configService.get<string>('JWT_TOKEN_AUDIENCE', 'freightflow-api'),
        expiresIn: this.configService.get<string>(
          'JWT_EXPIRES_IN',
          '15m',
        ) as StringValue,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        issuer: this.configService.get<string>('JWT_TOKEN_ISSUER', 'freightflow'),
        audience: this.configService.get<string>('JWT_TOKEN_AUDIENCE', 'freightflow-api'),
        expiresIn: this.configService.get<string>(
          'JWT_REFRESH_EXPIRES_IN',
          '7d',
        ) as StringValue,
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private buildAuthResponse(user: User, tokens: AuthTokens): AuthResponse {
    const { passwordHash: _ph, refreshToken: _rt, ...safeUser } = user;
    return {
      user: safeUser,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }
}
