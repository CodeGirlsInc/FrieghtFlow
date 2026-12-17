import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MailerService } from '@nestjs-modules/mailer';
import { BidEvent } from '../bids/bids.service';
import { BidStatus } from '../bids/entities/bid.entity';
import { User } from '../users/entities/user.entity';
import { NotificationPreferencesService } from '../notification-preferences/notification-preferences.service';
import { escapeHtml } from '../common/escape-html';

@Injectable()
export class BidNotificationsListener {
  private readonly logger = new Logger(BidNotificationsListener.name);

  constructor(
    private readonly mailerService: MailerService,
    private readonly prefsService: NotificationPreferencesService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  @OnEvent('bid.submitted')
  async onSubmitted(evt: BidEvent): Promise<void> {
    await this.notify(
      evt.shipment.shipperId,
      `New bid on shipment ${evt.shipment.trackingNumber}`,
      `A carrier bid ${evt.bid.proposedPrice} on your shipment.`,
      evt,
    );
  }

  @OnEvent('bid.accepted')
  async onAccepted(evt: BidEvent): Promise<void> {
    await this.notify(
      evt.bid.carrierId,
      `Your bid was accepted for ${evt.shipment.trackingNumber}`,
      'The shipper accepted your bid.',
      evt,
    );
  }

  @OnEvent('bid.rejected')
  async onRejected(evt: BidEvent): Promise<void> {
    // A withdrawn bid is the carrier's own action; do not tell them it was rejected.
    if (evt.bid.status === BidStatus.WITHDRAWN) return;
    await this.notify(
      evt.bid.carrierId,
      `Your bid was not selected for ${evt.shipment.trackingNumber}`,
      'The shipper chose another bid.',
      evt,
    );
  }

  private async notify(
    userId: string,
    subject: string,
    text: string,
    evt: BidEvent,
  ): Promise<void> {
    try {
      // No dedicated bid preference exists; reuse the shipment-accepted toggle.
      if (!(await this.prefsService.isEnabled(userId, 'shipmentAccepted'))) {
        return;
      }
      const user = await this.userRepo.findOne({ where: { id: userId } });
      if (!user) return;
      await this.mailerService.sendMail({
        to: user.email,
        subject,
        html: `<p>${escapeHtml(text)}</p><p>Tracking #: ${escapeHtml(evt.shipment.trackingNumber)}</p>`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to send bid email to ${userId}: ${msg}`);
    }
  }
}
