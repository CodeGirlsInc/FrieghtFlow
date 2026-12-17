import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { ShipmentsModule } from './shipments/shipments.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AdminModule } from './admin/admin.module';
import { DocumentsModule } from './documents/documents.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { AddressesModule } from './addresses/addresses.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { BidsModule } from './bids/bids.module';
import { NotificationPreferencesModule } from './notification-preferences/notification-preferences.module';
import { AdminAuditInterceptor } from './audit-log/admin-audit.interceptor';
import { CarriersModule } from './carriers/carriers.module';
import { ReviewsModule } from './reviews/reviews.module';
import { PaymentsModule } from './payments/payments.module';
import { StellarModule } from './stellar/stellar.module';
import { HealthModule } from './health/health.module';
import {
  shipmentCreateTracker,
  forgotPasswordTracker,
} from './common/throttler-trackers';
import { appConfigValidationSchema } from './config/app-config.validation';
import { AppLoggerModule } from './logger/logger.module';

const throttlerErrorMessage = (context: ExecutionContext): string => {
  const request = context.switchToHttp().getRequest<{ method?: string }>();

  const isShipmentCreation =
    request.method === 'POST' &&
    context.getClass().name === 'ShipmentsController' &&
    context.getHandler().name === 'create';

  if (isShipmentCreation) {
    return 'Shipment creation rate limit exceeded. Authenticated users can create up to 10 shipments per minute.';
  }

  return 'Too Many Requests';
};

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: appConfigValidationSchema,
      validationOptions: {
        allowUnknown: false,
        abortEarly: false,
      },
    }),
    EventEmitterModule.forRoot({ wildcard: false, delimiter: '.' }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      errorMessage: throttlerErrorMessage,
      throttlers: [
        {
          name: 'default',
          ttl: 60_000, // 1 minute window
          limit: 60, // 60 requests per minute (general)
        },
        {
          name: 'auth',
          ttl: 60_000, // 1 minute window
          limit: 10, // 10 requests per minute (auth routes)
        },
        {
          name: 'shipmentCreate',
          ttl: 60_000,
          limit: 10,
          getTracker: (_request, context) => shipmentCreateTracker(context),
        },
        {
          name: 'forgotPassword',
          ttl: 900_000, // 15 minutes
          limit: 3, // 3 requests per 15 min per target email
          getTracker: (_request, context) => forgotPasswordTracker(context),
        },
      ],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        database: configService.get('DATABASE_NAME'),
        password: configService.get('DATABASE_PASSWORD'),
        username: configService.get('DATABASE_USERNAME'),
        port: +configService.get('DATABASE_PORT'),
        host: configService.get('DATABASE_HOST'),
        autoLoadEntities: true,
        synchronize: configService.get('NODE_ENV') !== 'production',
      }),
    }),
    UsersModule,
    AuthModule,
    ShipmentsModule,
    NotificationsModule,
    AdminModule,
    DocumentsModule,
    WebhooksModule,
    AddressesModule,
    AuditLogModule,
    BidsModule,
    NotificationPreferencesModule,
    CarriersModule,
    ReviewsModule,
    PaymentsModule,
    StellarModule,
    HealthModule,
    AppLoggerModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AdminAuditInterceptor,
    },
  ],
})
export class AppModule {}
