import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import {
  SHIPMENT_ACCEPTED,
  SHIPMENT_CANCELLED,
  SHIPMENT_COMPLETED,
  SHIPMENT_DELIVERED,
  SHIPMENT_DISPUTED,
  SHIPMENT_DISPUTE_RESOLVED,
  SHIPMENT_IN_TRANSIT,
  ShipmentEvent,
} from '../shipments/events/shipment.events';

const PAGE_SIZE = 20;

@Injectable()
export class NotificationInboxService {
  private readonly logger = new Logger(NotificationInboxService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly repo: Repository<Notification>,
  ) {}

  @OnEvent(SHIPMENT_ACCEPTED)
  onAccepted(event: ShipmentEvent) {
    return this.record(SHIPMENT_ACCEPTED, 'Shipment accepted', event);
  }

  @OnEvent(SHIPMENT_IN_TRANSIT)
  onInTransit(event: ShipmentEvent) {
    return this.record(SHIPMENT_IN_TRANSIT, 'Shipment in transit', event);
  }

  @OnEvent(SHIPMENT_DELIVERED)
  onDelivered(event: ShipmentEvent) {
    return this.record(SHIPMENT_DELIVERED, 'Shipment delivered', event);
  }

  @OnEvent(SHIPMENT_COMPLETED)
  onCompleted(event: ShipmentEvent) {
    return this.record(SHIPMENT_COMPLETED, 'Shipment completed', event);
  }

  @OnEvent(SHIPMENT_CANCELLED)
  onCancelled(event: ShipmentEvent) {
    return this.record(SHIPMENT_CANCELLED, 'Shipment cancelled', event);
  }

  @OnEvent(SHIPMENT_DISPUTED)
  onDisputed(event: ShipmentEvent) {
    return this.record(SHIPMENT_DISPUTED, 'Dispute raised', event);
  }

  @OnEvent(SHIPMENT_DISPUTE_RESOLVED)
  onResolved(event: ShipmentEvent) {
    return this.record(SHIPMENT_DISPUTE_RESOLVED, 'Dispute resolved', event);
  }

  async list(userId: string, page: number) {
    const [data, total] = await this.repo.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    const unread = await this.repo.count({ where: { userId, readAt: IsNull() } });
    return { data, total, unread, page, totalPages: Math.ceil(total / PAGE_SIZE) };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const result = await this.repo.update({ id, userId }, { readAt: new Date() });
    if (!result.affected) throw new NotFoundException('Notification not found');
  }

  async markAllRead(userId: string): Promise<void> {
    await this.repo.update({ userId, readAt: IsNull() }, { readAt: new Date() });
  }

  private async record(type: string, label: string, { shipment, actorId }: ShipmentEvent) {
    const recipients = [shipment.shipperId, shipment.carrierId].filter(
      (id): id is string => Boolean(id) && id !== actorId,
    );
    try {
      for (const userId of recipients) {
        await this.repo.save(
          this.repo.create({
            userId,
            type,
            message: `${label}: ${shipment.trackingNumber}`,
            data: { shipmentId: shipment.id },
          }),
        );
      }
    } catch (err) {
      this.logger.error('Could not store notification', err as Error);
    }
  }
}
