import { Module } from '@nestjs/common';
import { Notification } from './entities/notification.entity';
import { NotificationInboxController } from './notification-inbox.controller';
import { NotificationInboxService } from './notification-inbox.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { NotificationsService } from './notifications.service';
import { NotificationsGateway } from './notifications.gateway';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { BidNotificationsListener } from './bid-notifications.listener';
import { NotificationPreferencesModule } from '../notification-preferences/notification-preferences.module';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '15m') as StringValue,
        },
      }),
    }),
    NotificationPreferencesModule,
    TypeOrmModule.forFeature([Notification, User]),
  ],
  controllers: [NotificationInboxController],
  providers: [
    NotificationsService,
    NotificationsGateway,
    NotificationInboxService,
    BidNotificationsListener,
  ],
})
export class NotificationsModule {}
