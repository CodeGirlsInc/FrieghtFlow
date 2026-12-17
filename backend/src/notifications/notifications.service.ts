import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { MailerService } from '@nestjs-modules/mailer';
import {
  SHIPMENT_ACCEPTED,
  SHIPMENT_IN_TRANSIT,
  SHIPMENT_DELIVERED,
  SHIPMENT_COMPLETED,
  SHIPMENT_CANCELLED,
  SHIPMENT_DISPUTED,
  SHIPMENT_DISPUTE_RESOLVED,
  ShipmentEvent,
} from '../shipments/events/shipment.events';
import { Shipment } from '../shipments/entities/shipment.entity';
import { escapeHtml } from '../common/escape-html';
import { NotificationPreferencesService } from '../notification-preferences/notification-preferences.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly mailerService: MailerService,
    @Optional() private readonly configService?: ConfigService,
    private readonly prefsService?: NotificationPreferencesService,
  ) {}

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private async sendSafe(
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.mailerService.sendMail({ to, subject, html });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === maxAttempts) {
          this.logger.error(
            `Email permanently failed after ${maxAttempts} attempts to ${to} (${subject}): ${msg}`,
          );
          return;
        }
        this.logger.warn(`Email attempt ${attempt} to ${to} failed: ${msg}`);
        await new Promise((r) => setTimeout(r, 500 * 2 ** (attempt - 1)));
      }
    }
  }

  private async recipientEnabled(
    userId: string,
    key: Parameters<NotificationPreferencesService['isEnabled']>[1],
  ): Promise<boolean> {
    try {
      return await this.prefsService.isEnabled(userId, key);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to read notification preferences for ${userId}: ${msg}`,
      );
      return true;
    }
  }

  private shipmentSummary(s: Shipment): string {
    return `
      <table style="border-collapse:collapse;width:100%;font-size:14px;">
        <tr><td style="padding:6px 0;color:#6b7280;">Tracking #</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(s.trackingNumber)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Route</td><td style="padding:6px 0;">${escapeHtml(s.origin)} → ${escapeHtml(s.destination)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Cargo</td><td style="padding:6px 0;">${escapeHtml(s.cargoDescription)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Weight</td><td style="padding:6px 0;">${escapeHtml(s.weightKg)} kg</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Value</td><td style="padding:6px 0;">${escapeHtml(s.currency)} ${Number(s.price).toLocaleString()}</td></tr>
      </table>
    `;
  }

  private get frontendUrl(): string {
    return this.configService?.get<string>('FRONTEND_URL') ?? 'https://app.freightflow.io';
  }

  private baseTemplate(title: string, body: string): string {
    const prefsUrl = `${this.frontendUrl}/settings/notifications`;
    return `
      <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;">
        <h2 style="color:#1e40af;margin-bottom:16px;">${title}</h2>
        ${body}
        <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb;" />
        <p style="color:#9ca3af;font-size:12px;">
          FreightFlow — Decentralized Freight Management<br/>
          <a href="${prefsUrl}" style="color:#6b7280;">Manage notification preferences</a>
        </p>
      </div>
    `;
  }

  /**
   * Wraps sendSafe to attach a List-Unsubscribe header pointing to the
   * notification preferences page.
   */
  private async sendWithUnsubscribe(
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    const prefsUrl = `${this.frontendUrl}/settings/notifications`;
    try {
      await this.mailerService.sendMail({
        to,
        subject,
        html,
        headers: {
          'List-Unsubscribe': `<${prefsUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to send email to ${to}: ${msg}`);
    }
  }

  // ── Event Handlers ───────────────────────────────────────────────────────────

  @OnEvent(SHIPMENT_ACCEPTED)
  async onShipmentAccepted({ shipment }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    if (!shipper || !carrier) return;

    // Notify shipper: a carrier accepted their shipment
    if (await this.recipientEnabled(shipper.id, 'shipmentAccepted')) {
      await this.sendSafe(
        shipper.email,
        `✅ Carrier found for your shipment ${shipment.trackingNumber}`,
        this.baseTemplate(
          'Your shipment has been accepted!',
          `
          <p>Hi ${escapeHtml(shipper.firstName)},</p>
          <p>Great news! <strong>${escapeHtml(carrier.firstName)} ${escapeHtml(carrier.lastName)}</strong> has accepted your shipment and will be handling the delivery.</p>
          ${this.shipmentSummary(shipment)}
          <p style="margin-top:16px;">You will receive another update when your cargo is picked up.</p>
          `,
        ),
      );
    }

    // Notify carrier: confirm they accepted
    if (await this.recipientEnabled(carrier.id, 'shipmentAccepted')) {
      await this.sendSafe(
        carrier.email,
        `📦 You accepted shipment ${shipment.trackingNumber}`,
        this.baseTemplate(
          'Shipment accepted — pickup next',
          `
          <p>Hi ${escapeHtml(carrier.firstName)},</p>
          <p>You have successfully accepted a shipment. Please proceed to pick up the cargo.</p>
          ${this.shipmentSummary(shipment)}
          <p style="margin-top:16px;"><strong>Pickup location:</strong> ${escapeHtml(shipment.origin)}</p>
          `,
        ),
      );
    }
  }

  @OnEvent(SHIPMENT_IN_TRANSIT)
  async onShipmentInTransit({ shipment }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    if (!shipper || !carrier) return;

    if (!(await this.recipientEnabled(shipper.id, 'shipmentInTransit'))) return;

    await this.sendSafe(
      shipper.email,
      `🚚 Your shipment ${shipment.trackingNumber} is on the way`,
      this.baseTemplate(
        'Shipment picked up — in transit',
        `
        <p>Hi ${escapeHtml(shipper.firstName)},</p>
        <p>Your cargo has been picked up by <strong>${escapeHtml(carrier.firstName)} ${escapeHtml(carrier.lastName)}</strong> and is now in transit.</p>
        ${this.shipmentSummary(shipment)}
        ${shipment.estimatedDeliveryDate ? `<p style="margin-top:16px;"><strong>Estimated delivery:</strong> ${new Date(shipment.estimatedDeliveryDate).toDateString()}</p>` : ''}
        `,
      ),
    );
  }

  @OnEvent(SHIPMENT_DELIVERED)
  async onShipmentDelivered({ shipment }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    if (!shipper || !carrier) return;

    // Notify shipper: please confirm delivery
    if (await this.recipientEnabled(shipper.id, 'shipmentDelivered')) {
      await this.sendSafe(
        shipper.email,
        `📬 Your shipment ${shipment.trackingNumber} has been delivered — action required`,
        this.baseTemplate(
          'Delivery reported — please confirm',
          `
          <p>Hi ${escapeHtml(shipper.firstName)},</p>
          <p><strong>${escapeHtml(carrier.firstName)} ${escapeHtml(carrier.lastName)}</strong> has marked your shipment as delivered on <strong>${new Date().toDateString()}</strong>.</p>
          ${this.shipmentSummary(shipment)}
          <p style="margin-top:16px;">Please log in to FreightFlow to <strong>confirm delivery</strong> and complete the transaction, or raise a dispute if there is an issue.</p>
          `,
        ),
      );
    }

    // Notify carrier: delivery marked, waiting for shipper confirmation
    if (await this.recipientEnabled(carrier.id, 'shipmentDelivered')) {
      await this.sendSafe(
        carrier.email,
        `✔️ Delivery marked for ${shipment.trackingNumber} — awaiting confirmation`,
        this.baseTemplate(
          'Delivery marked — awaiting shipper confirmation',
          `
          <p>Hi ${escapeHtml(carrier.firstName)},</p>
          <p>You have successfully marked shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong> as delivered. The shipper has been notified and will confirm receipt shortly.</p>
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }
  }

  @OnEvent(SHIPMENT_COMPLETED)
  async onShipmentCompleted({ shipment }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    if (!shipper || !carrier) return;

    // Notify carrier: delivery confirmed, job done
    if (await this.recipientEnabled(carrier.id, 'shipmentCompleted')) {
      await this.sendSafe(
        carrier.email,
        `🎉 Shipment ${shipment.trackingNumber} completed — delivery confirmed`,
        this.baseTemplate(
          'Job complete — delivery confirmed by shipper',
          `
          <p>Hi ${escapeHtml(carrier.firstName)},</p>
          <p>The shipper has confirmed receipt of shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong>. This job is now complete.</p>
          ${this.shipmentSummary(shipment)}
          <p style="margin-top:16px;">Thank you for your service on FreightFlow!</p>
          `,
        ),
      );
    }

    // Notify shipper: transaction complete
    if (await this.recipientEnabled(shipper.id, 'shipmentCompleted')) {
      await this.sendSafe(
        shipper.email,
        `✅ Shipment ${shipment.trackingNumber} completed successfully`,
        this.baseTemplate(
          'Shipment completed',
          `
          <p>Hi ${escapeHtml(shipper.firstName)},</p>
          <p>Your shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong> has been completed successfully. Thank you for using FreightFlow!</p>
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }
  }

  @OnEvent(SHIPMENT_CANCELLED)
  async onShipmentCancelled({
    shipment,
    reason,
  }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    const reasonNote = reason
      ? `<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>`
      : '';

    if (
      shipper &&
      (await this.recipientEnabled(shipper.id, 'shipmentCancelled'))
    ) {
      await this.sendSafe(
        shipper.email,
        `❌ Shipment ${shipment.trackingNumber} has been cancelled`,
        this.baseTemplate(
          'Shipment cancelled',
          `
          <p>Hi ${escapeHtml(shipper.firstName)},</p>
          <p>Shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong> has been cancelled.</p>
          ${reasonNote}
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }

    if (
      carrier &&
      (await this.recipientEnabled(carrier.id, 'shipmentCancelled'))
    ) {
      await this.sendSafe(
        carrier.email,
        `❌ Shipment ${shipment.trackingNumber} has been cancelled`,
        this.baseTemplate(
          'Shipment cancelled',
          `
          <p>Hi ${escapeHtml(carrier.firstName)},</p>
          <p>Shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong> that you were assigned to has been cancelled.</p>
          ${reasonNote}
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }
  }

  @OnEvent(SHIPMENT_DISPUTED)
  async onShipmentDisputed({ shipment, reason }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    const reasonNote = reason
      ? `<p><strong>Reason for dispute:</strong> ${escapeHtml(reason)}</p>`
      : '';

    if (
      shipper &&
      (await this.recipientEnabled(shipper.id, 'shipmentDisputed'))
    ) {
      await this.sendSafe(
        shipper.email,
        `⚠️ Dispute raised on shipment ${shipment.trackingNumber}`,
        this.baseTemplate(
          'A dispute has been raised',
          `
          <p>Hi ${escapeHtml(shipper.firstName)},</p>
          <p>A dispute has been raised on shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong>. Our team will review and resolve it.</p>
          ${reasonNote}
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }

    if (
      carrier &&
      (await this.recipientEnabled(carrier.id, 'shipmentDisputed'))
    ) {
      await this.sendSafe(
        carrier.email,
        `⚠️ Dispute raised on shipment ${shipment.trackingNumber}`,
        this.baseTemplate(
          'A dispute has been raised',
          `
          <p>Hi ${escapeHtml(carrier.firstName)},</p>
          <p>A dispute has been raised on shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong>. Our team will review and resolve it.</p>
          ${reasonNote}
          ${this.shipmentSummary(shipment)}
          `,
        ),
      );
    }
  }

  @OnEvent(SHIPMENT_DISPUTE_RESOLVED)
  async onDisputeResolved({ shipment, reason }: ShipmentEvent): Promise<void> {
    const { shipper, carrier } = shipment;
    const outcome = shipment.status.toUpperCase();
    const reasonNote = reason
      ? `<p><strong>Resolution note:</strong> ${escapeHtml(reason)}</p>`
      : '';

    const body = (firstName: string) =>
      this.baseTemplate(
        `Dispute resolved — ${outcome}`,
        `
      <p>Hi ${firstName},</p>
      <p>The dispute on shipment <strong>${escapeHtml(shipment.trackingNumber)}</strong> has been reviewed and resolved by our admin team.</p>
      <p><strong>Outcome:</strong> ${outcome}</p>
      ${reasonNote}
      ${this.shipmentSummary(shipment)}
      `,
      );

    if (
      shipper &&
      (await this.recipientEnabled(shipper.id, 'disputeResolved'))
    ) {
      await this.sendSafe(
        shipper.email,
        `🔔 Dispute resolved for shipment ${shipment.trackingNumber}`,
        body(shipper.firstName),
      );
    }
    if (
      carrier &&
      (await this.recipientEnabled(carrier.id, 'disputeResolved'))
    ) {
      await this.sendSafe(
        carrier.email,
        `🔔 Dispute resolved for shipment ${shipment.trackingNumber}`,
        body(carrier.firstName),
      );
    }
  }
}
