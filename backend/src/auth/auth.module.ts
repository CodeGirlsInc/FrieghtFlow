import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { MailerModule } from '@nestjs-modules/mailer';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { UsersModule } from '../users/users.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TwoFactorOtp } from './entities/two-factor-otp.entity';
import { TwoFactorService } from './two-factor.service';
import { RefreshSession } from './entities/refresh-session.entity';
import { RefreshSessionService } from './refresh-session.service';
import { TwoFactorLoginService } from './two-factor-login.service';
import { TwoFactorController } from './two-factor.controller';

import { WalletLinkController } from './wallet-link.controller';
import { WalletLinkService } from './wallet-link.service';

@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([TwoFactorOtp, RefreshSession]),
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>(
            'JWT_EXPIRES_IN',
            '15m',
          ) as StringValue,
        },
      }),
    }),
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        transport: {
          host: configService.get<string>(
            'MAIL_HOST',
            'sandbox.smtp.mailtrap.io',
          ),
          port: configService.get<number>('MAIL_PORT', 2525),
          auth: {
            user: configService.get<string>('MAIL_USER'),
            pass: configService.get<string>('MAIL_PASS'),
          },
        },
        defaults: {
          from: configService.get<string>(
            'MAIL_FROM',
            'noreply@freightflow.io',
          ),
        },
      }),
    }),
  ],
  controllers: [AuthController, TwoFactorController, WalletLinkController],
  providers: [
    AuthService,
    TwoFactorService,
    RefreshSessionService,
    TwoFactorLoginService,
    WalletLinkService,
    JwtStrategy,
    LocalStrategy,
  ],
  exports: [AuthService, TwoFactorService],
})
export class AuthModule {}
