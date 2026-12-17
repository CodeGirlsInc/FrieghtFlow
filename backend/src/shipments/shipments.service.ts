import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Readable, Transform } from 'node:stream';
import {
  Repository,
  FindOptionsWhere,
  ILike,
  SelectQueryBuilder,
  Not,
  Between,
  MoreThanOrEqual,
  LessThanOrEqual,
} from 'typeorm';
import { AnalyticsQueryDto } from './dto/analytics-query.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID as uuidv4 } from 'crypto';
import { Shipment } from './entities/shipment.entity';
import { Bid, BidStatus } from '../bids/entities/bid.entity';
import { ShipmentStatusHistory } from './entities/shipment-status-history.entity';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { UpdateShipmentDto } from './dto/update-shipment.dto';
import { QueryShipmentDto } from './dto/query-shipment.dto';
import { BatchCreateShipmentsDto } from './dto/batch-create-shipments.dto';
import {
  BatchCreateResultDto,
  BatchItemResultDto,
} from './dto/batch-create-result.dto';
import { ExportShipmentsDto } from './dto/export-shipments.dto';
import { ShipmentStatus } from '../common/enums/shipment-status.enum';
import { UserRole } from '../common/enums/role.enum';
import { User } from '../users/entities/user.entity';
import { PaymentsService } from '../payments/payments.service';
import { CancellationFeeService } from './cancellation-fee.service';
import { calculateInsurancePremium } from './insurance-premium.util';
import {
  normalizeTrackingNumber,
  isValidTrackingNumberFormat,
} from './tracking-number.util';
import { resolveToDate, fillDailyTrends } from './analytics.util';
import { isFutureDate, isDeliveryAfterPickup } from './shipment-date.util';
import {
  SHIPMENT_CREATED,
  SHIPMENT_ACCEPTED,
  SHIPMENT_IN_TRANSIT,
  SHIPMENT_DELIVERED,
  SHIPMENT_COMPLETED,
  SHIPMENT_CANCELLED,
  SHIPMENT_DISPUTED,
  SHIPMENT_DISPUTE_RESOLVED,
  ShipmentEvent,
} from './events/shipment.events';

export interface PaginatedShipments {
  data: Shipment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type ShipmentExportFormat = ExportShipmentsDto['format'];

type ShipmentExportRow = {
  id: string;
  trackingNumber: string;
  shipperId: string;
  carrierId: string | null;
  origin: string;
  destination: string;
  cargoDescription: string;
  weightKg: string | number;
  volumeCbm: string | number | null;
  price: string | number;
  currency: string;
  status: ShipmentStatus;
  pickupDate: Date | string | null;
  estimatedDeliveryDate: Date | string | null;
  actualDeliveryDate: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

interface ShipmentExportResult {
  stream: Readable;
  contentType: string;
  fileName: string;
}

type ShipmentExportValue = string | number | Date | null | undefined;

export type ShipmentHistoryActor = Pick<
  User,
  'id' | 'firstName' | 'lastName' | 'role'
>;

export type ShipmentHistoryEntry = Omit<ShipmentStatusHistory, 'changedBy'> & {
  changedBy: ShipmentHistoryActor | null;
};

@Injectable()
export class ShipmentsService {
  private readonly exportColumns: Array<keyof ShipmentExportRow> = [
    'id',
    'trackingNumber',
    'shipperId',
    'carrierId',
    'origin',
    'destination',
    'cargoDescription',
    'weightKg',
    'volumeCbm',
    'price',
    'currency',
    'status',
    'pickupDate',
    'estimatedDeliveryDate',
    'actualDeliveryDate',
    'createdAt',
    'updatedAt',
  ];

  constructor(
    @InjectRepository(Shipment)
    private readonly shipmentRepo: Repository<Shipment>,
    @InjectRepository(ShipmentStatusHistory)
    private readonly historyRepo: Repository<ShipmentStatusHistory>,
    private readonly eventEmitter: EventEmitter2,
    private readonly paymentsService: PaymentsService,
    private readonly cancellationFeeService: CancellationFeeService,
  ) {}

  // ── Tracking number ──────────────────────────────────────────────────────────

  private generateTrackingNumber(): string {
    const prefix = 'FF';
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = uuidv4().replace(/-/g, '').slice(0, 6).toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
  }

  // ── Status transition guard ──────────────────────────────────────────────────

  private assertTransitionAllowed(
    from: ShipmentStatus,
    to: ShipmentStatus,
    actorRole: UserRole,
  ): void {
    // Roles are declared per (from → to) edge rather than per `from` state:
    // cancelling is open to the shipper at every cancellable stage, while
    // moving a shipment in transit is still carrier-only.
    type TransitionRule = { to: ShipmentStatus; roles: UserRole[] };

    const allowed: Partial<Record<ShipmentStatus, TransitionRule[]>> = {
      [ShipmentStatus.PENDING]: [
        {
          to: ShipmentStatus.ACCEPTED,
          roles: [UserRole.CARRIER, UserRole.SHIPPER, UserRole.ADMIN],
        },
        {
          to: ShipmentStatus.CANCELLED,
          roles: [UserRole.CARRIER, UserRole.SHIPPER, UserRole.ADMIN],
        },
      ],
      [ShipmentStatus.ACCEPTED]: [
        {
          to: ShipmentStatus.IN_TRANSIT,
          roles: [UserRole.CARRIER, UserRole.ADMIN],
        },
        {
          to: ShipmentStatus.CANCELLED,
          roles: [UserRole.CARRIER, UserRole.SHIPPER, UserRole.ADMIN],
        },
      ],
      [ShipmentStatus.IN_TRANSIT]: [
        {
          to: ShipmentStatus.DELIVERED,
          roles: [UserRole.CARRIER, UserRole.ADMIN],
        },
        {
          to: ShipmentStatus.DISPUTED,
          roles: [UserRole.CARRIER, UserRole.ADMIN],
        },
        // A shipment can still be called off while the cargo is moving;
        // it is charged the IN_TRANSIT cancellation tier.
        {
          to: ShipmentStatus.CANCELLED,
          roles: [UserRole.CARRIER, UserRole.SHIPPER, UserRole.ADMIN],
        },
      ],
      [ShipmentStatus.DELIVERED]: [
        {
          to: ShipmentStatus.COMPLETED,
          roles: [UserRole.SHIPPER, UserRole.ADMIN],
        },
        {
          to: ShipmentStatus.DISPUTED,
          roles: [UserRole.SHIPPER, UserRole.ADMIN],
        },
      ],
      [ShipmentStatus.DISPUTED]: [
        { to: ShipmentStatus.COMPLETED, roles: [UserRole.ADMIN] },
        { to: ShipmentStatus.CANCELLED, roles: [UserRole.ADMIN] },
      ],
    };

    const rule = allowed[from]?.find((candidate) => candidate.to === to);
    if (!rule) {
      throw new BadRequestException(
        `Cannot transition shipment from "${from}" to "${to}"`,
      );
    }
    if (!rule.roles.includes(actorRole)) {
      throw new ForbiddenException(
        `Role "${actorRole}" cannot perform this status transition`,
      );
    }
  }

  // ── History recorder ─────────────────────────────────────────────────────────

  private async recordHistory(
    shipmentId: string,
    fromStatus: ShipmentStatus | null,
    toStatus: ShipmentStatus,
    changedById: string,
    reason?: string,
  ): Promise<void> {
    const entry = this.historyRepo.create({
      shipmentId,
      fromStatus,
      toStatus,
      changedById,
      reason: reason ?? null,
    });
    await this.historyRepo.save(entry);
  }

  // ── CRUD ─────────────────────────────────────────────────────────────────────

  async create(shipperId: string, dto: CreateShipmentDto): Promise<Shipment> {
    const insurancePremium = calculateInsurancePremium(
      dto.price,
      !!dto.isInsured,
    );

    const shipment = this.shipmentRepo.create({
      trackingNumber: this.generateTrackingNumber(),
      shipperId,
      carrierId: null,
      origin: dto.origin,
      destination: dto.destination,
      cargoDescription: dto.cargoDescription,
      cargoCategory: dto.cargoCategory ?? null,
      weightKg: dto.weightKg,
      volumeCbm: dto.volumeCbm ?? null,
      price: dto.price,
      listedPrice: dto.price,
      currency: dto.currency ?? 'USD',
      notes: dto.notes ?? null,
      status: ShipmentStatus.PENDING,
      isInsured: dto.isInsured ?? false,
      onChainShipmentId: null,
      insurancePremium,
      pickupDate: dto.pickupDate ? new Date(dto.pickupDate) : null,
      estimatedDeliveryDate: dto.estimatedDeliveryDate
        ? new Date(dto.estimatedDeliveryDate)
        : null,
    });

    if (shipment.estimatedDeliveryDate) {
      if (!isFutureDate(new Date(shipment.estimatedDeliveryDate))) {
        throw new BadRequestException(
          'estimatedDeliveryDate must be in the future',
        );
      }
      if (
        shipment.pickupDate &&
        !isDeliveryAfterPickup(
          new Date(shipment.pickupDate),
          new Date(shipment.estimatedDeliveryDate),
        )
      ) {
        throw new BadRequestException(
          'estimatedDeliveryDate must not be before pickupDate',
        );
      }
    }

    const saved = await this.shipmentRepo.save(shipment);
    await this.recordHistory(
      saved.id,
      null,
      ShipmentStatus.PENDING,
      shipperId,
      'Shipment created',
    );
    // Reload with relations for notification payload
    const full = await this.findOne(saved.id);
    this.eventEmitter.emit(
      SHIPMENT_CREATED,
      new ShipmentEvent(full, shipperId),
    );
    return saved;
  }

  /**
   * Creates each shipment in its own transaction so one invalid item cannot
   * roll back the whole batch. Every item is reported back with its own
   * success flag and either the new shipment id or the failure reason.
   */
  async batchCreate(
    shipperId: string,
    dto: BatchCreateShipmentsDto,
  ): Promise<BatchCreateResultDto> {
    const results: BatchItemResultDto[] = [];

    // Process each shipment individually for per-item validation reporting
    for (let i = 0; i < dto.shipments.length; i++) {
      const shipmentDto = dto.shipments[i];
      const queryRunner =
        this.shipmentRepo.manager.connection.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        const insurancePremium = calculateInsurancePremium(
          shipmentDto.price,
          !!shipmentDto.isInsured,
        );

        const shipment = this.shipmentRepo.create({
          trackingNumber: this.generateTrackingNumber(),
          shipperId,
          carrierId: null,
          origin: shipmentDto.origin,
          destination: shipmentDto.destination,
          cargoDescription: shipmentDto.cargoDescription,
          cargoCategory: shipmentDto.cargoCategory ?? null,
          weightKg: shipmentDto.weightKg,
          volumeCbm: shipmentDto.volumeCbm ?? null,
          price: shipmentDto.price,
          listedPrice: shipmentDto.price,
          currency: shipmentDto.currency ?? 'USD',
          notes: shipmentDto.notes ?? null,
          status: ShipmentStatus.PENDING,
          isInsured: shipmentDto.isInsured ?? false,
          onChainShipmentId: null,
          insurancePremium,
          pickupDate: shipmentDto.pickupDate
            ? new Date(shipmentDto.pickupDate)
            : null,
          estimatedDeliveryDate: shipmentDto.estimatedDeliveryDate
            ? new Date(shipmentDto.estimatedDeliveryDate)
            : null,
        });

        const saved = await queryRunner.manager.save(shipment);

        await this.recordHistory(
          saved.id,
          null,
          ShipmentStatus.PENDING,
          shipperId,
          'Shipment created via batch',
        );

        await queryRunner.commitTransaction();

        // Emit event for successfully created shipment
        const full = await this.findOne(saved.id);
        this.eventEmitter.emit(
          SHIPMENT_CREATED,
          new ShipmentEvent(full, shipperId),
        );

        results.push({
          index: i,
          success: true,
          id: saved.id,
        });
      } catch (error) {
        await queryRunner.rollbackTransaction();
        results.push({
          index: i,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      } finally {
        await queryRunner.release();
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return {
      total: dto.shipments.length,
      succeeded,
      failed,
      items: results,
    };
  }

  async findAll(
    user: User,
    query: QueryShipmentDto,
  ): Promise<PaginatedShipments> {
    const {
      page = 1,
      limit = 20,
      status,
      origin,
      destination,
      cargoCategory,
    } = query;
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<Shipment> = {};

    // Shippers only see their own shipments; carriers see ones assigned to them
    if (user.role === UserRole.SHIPPER) {
      where.shipperId = user.id;
    } else if (user.role === UserRole.CARRIER) {
      where.carrierId = user.id;
    }
    // ADMIN sees all

    if (status) where.status = status;
    if (origin) where.origin = ILike(`%${origin}%`);
    if (destination) where.destination = ILike(`%${destination}%`);
    if (cargoCategory) where.cargoCategory = cargoCategory;

    const [data, total] = await this.shipmentRepo.findAndCount({
      where,
      relations: ['shipper', 'carrier'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findMarketplace(query: QueryShipmentDto): Promise<PaginatedShipments> {
    const { page = 1, limit = 20, origin, destination, cargoCategory, minPrice, maxPrice } = query;
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<Shipment> = {
      status: ShipmentStatus.PENDING,
    };
    if (origin) where.origin = ILike(`%${origin}%`);
    if (destination) where.destination = ILike(`%${destination}%`);
    if (cargoCategory) where.cargoCategory = cargoCategory;
    if (minPrice !== undefined && maxPrice !== undefined) {
      where.price = Between(minPrice, maxPrice);
    } else if (minPrice !== undefined) {
      where.price = MoreThanOrEqual(minPrice);
    } else if (maxPrice !== undefined) {
      where.price = LessThanOrEqual(maxPrice);
    }

    const [data, total] = await this.shipmentRepo.findAndCount({
      where,
      relations: ['shipper'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  private assertShipmentAccess(shipment: Shipment, user?: User): void {
    if (!user || user.role === UserRole.ADMIN) return;

    const isRelatedUser =
      shipment.shipperId === user.id || shipment.carrierId === user.id;

    if (!isRelatedUser) {
      throw new ForbiddenException(
        'Not authorised to access this shipment',
      );
    }
  }

  async findOne(id: string, user?: User): Promise<Shipment> {
    const shipment = await this.shipmentRepo.findOne({
      where: { id },
      relations: ['shipper', 'carrier'],
    });
    if (!shipment) throw new NotFoundException(`Shipment ${id} not found`);
    this.assertShipmentAccess(shipment, user);
    return shipment;
  }

  async getHistory(
    shipmentId: string,
    user?: User,
  ): Promise<ShipmentHistoryEntry[]> {
    await this.findOne(shipmentId, user);
    const history = await this.historyRepo.find({
      where: { shipmentId },
      relations: ['changedBy'],
      order: { changedAt: 'ASC' },
    });

    return history.map((entry) => ({
      id: entry.id,
      shipmentId: entry.shipmentId,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      changedBy: entry.changedBy
        ? {
            id: entry.changedBy.id,
            firstName: entry.changedBy.firstName,
            lastName: entry.changedBy.lastName,
            role: entry.changedBy.role,
          }
        : null,
      changedById: entry.changedById,
      reason: entry.reason,
      changedAt: entry.changedAt,
    }));
  }

  async exportShipments(
    user: User,
    format: ShipmentExportFormat,
  ): Promise<ShipmentExportResult> {
    if (user.role !== UserRole.SHIPPER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only shippers and admins can export shipments',
      );
    }

    const queryBuilder = this.buildExportQuery(user);
    const rowStream = (await queryBuilder.stream()) as Readable;
    const timeLabel = new Date().toISOString().replace(/[.:]/g, '-');

    return {
      stream:
        format === 'csv'
          ? this.createCsvExportStream(rowStream)
          : this.createJsonExportStream(rowStream),
      contentType:
        format === 'csv'
          ? 'text/csv; charset=utf-8'
          : 'application/json; charset=utf-8',
      fileName: `shipments-${user.role === UserRole.ADMIN ? 'all' : user.id}-${timeLabel}.${format}`,
    };
  }

  /**
   * Public tracking view: status and route only. The full shipment (price,
   * cargo description, notes, party records) is never returned here.
   */
  async findByTracking(rawTrackingNumber: string) {
    const trackingNumber = normalizeTrackingNumber(rawTrackingNumber);
    if (!isValidTrackingNumberFormat(trackingNumber)) {
      throw new BadRequestException('Invalid tracking number format');
    }
    const shipment = await this.shipmentRepo.findOne({
      where: { trackingNumber },
    });
    if (!shipment) {
      throw new NotFoundException(
        `No shipment found for tracking number ${trackingNumber}`,
      );
    }

    // The public tracking page also wants a timeline, and the authenticated
    // `GET /shipments/:id/history` it used to call for one rejects a stranger
    // with 403 (issue #1669). Returning the timeline here closes that gap.
    //
    // Deliberately *not* `getHistory`: that returns full `ShipmentStatusHistory`
    // rows including `changedBy` and `reason`, which would leak a user id and
    // whatever free text a party typed into an endpoint that now has no
    // authentication on it. Only the status and its timestamp are public.
    const history = await this.historyRepo.find({
      where: { shipmentId: shipment.id },
      order: { changedAt: 'ASC' },
    });

    return {
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      origin: shipment.origin,
      destination: shipment.destination,
      pickupDate: shipment.pickupDate,
      estimatedDeliveryDate: shipment.estimatedDeliveryDate,
      actualDeliveryDate: shipment.actualDeliveryDate,
      updatedAt: shipment.updatedAt,
      timeline: history.map((entry) => ({
        status: entry.toStatus,
        changedAt: entry.changedAt,
      })),
    };
  }

  async update(
    id: string,
    shipperId: string,
    dto: UpdateShipmentDto,
    role?: UserRole,
  ): Promise<Shipment> {
    const shipment = await this.findOne(id);

    if (shipment.shipperId !== shipperId && role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the shipper can update this shipment');
    }
    if (shipment.status !== ShipmentStatus.PENDING) {
      throw new BadRequestException(
        'Can only update shipments in PENDING status',
      );
    }

    if (dto.notes !== undefined) shipment.notes = dto.notes;
    if (dto.pickupDate !== undefined)
      shipment.pickupDate = new Date(dto.pickupDate);
    if (dto.estimatedDeliveryDate !== undefined) {
      shipment.estimatedDeliveryDate = new Date(dto.estimatedDeliveryDate);
      if (!isFutureDate(shipment.estimatedDeliveryDate)) {
        throw new BadRequestException(
          'estimatedDeliveryDate must be in the future',
        );
      }
    }
    if (
      shipment.pickupDate &&
      shipment.estimatedDeliveryDate &&
      !isDeliveryAfterPickup(
        new Date(shipment.pickupDate),
        new Date(shipment.estimatedDeliveryDate),
      )
    ) {
      throw new BadRequestException(
        'estimatedDeliveryDate must not be before pickupDate',
      );
    }

    return this.shipmentRepo.save(shipment);
  }

  // ── Status transitions ───────────────────────────────────────────────────────

  async accept(shipmentId: string, carrier: User): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);
    if (shipment.status !== ShipmentStatus.PENDING) {
      throw new ConflictException('Shipment has already been accepted');
    }
    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.ACCEPTED,
      carrier.role,
    );

    const saved = await this.shipmentRepo.manager.transaction(async (manager) => {
      const result = await manager.update(
        Shipment,
        { id: shipmentId, status: ShipmentStatus.PENDING },
        { carrierId: carrier.id, status: ShipmentStatus.ACCEPTED },
      );
      if (result.affected !== 1) {
        throw new ConflictException('Shipment has already been accepted');
      }

      await manager.update(
        Bid,
        { shipmentId, carrierId: carrier.id, status: BidStatus.PENDING },
        { status: BidStatus.ACCEPTED },
      );
      await manager.update(
        Bid,
        {
          shipmentId,
          carrierId: Not(carrier.id),
          status: BidStatus.PENDING,
        },
        { status: BidStatus.REJECTED },
      );
      const accepted = await manager.findOne(Shipment, {
        where: { id: shipmentId },
      });
      if (!accepted) throw new NotFoundException('Shipment not found');
      accepted.carrier = carrier;
      await manager.save(
        this.historyRepo.create({
          shipmentId,
          fromStatus: ShipmentStatus.PENDING,
          toStatus: ShipmentStatus.ACCEPTED,
          changedById: carrier.id,
          reason: null,
        }),
      );
      return accepted;
    });
    this.eventEmitter.emit(
      SHIPMENT_ACCEPTED,
      new ShipmentEvent(saved, carrier.id),
    );
    return saved;
  }

  async markInTransit(shipmentId: string, carrier: User): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);

    if (shipment.carrierId !== carrier.id && carrier.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only the assigned carrier can mark this shipment in transit',
      );
    }
    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.IN_TRANSIT,
      carrier.role,
    );

    await this.paymentsService.assertFundedForPickup(shipmentId);

    const saved = await this.transitionAtomically(
      shipmentId,
      ShipmentStatus.ACCEPTED,
      ShipmentStatus.IN_TRANSIT,
      carrier.id,
    );
    this.eventEmitter.emit(
      SHIPMENT_IN_TRANSIT,
      new ShipmentEvent(saved, carrier.id),
    );
    return saved;
  }

  async markDelivered(shipmentId: string, carrier: User): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);

    if (shipment.carrierId !== carrier.id && carrier.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only the assigned carrier can mark this shipment delivered',
      );
    }
    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.DELIVERED,
      carrier.role,
    );

    const saved = await this.transitionAtomically(
      shipmentId,
      ShipmentStatus.IN_TRANSIT,
      ShipmentStatus.DELIVERED,
      carrier.id,
      { actualDeliveryDate: new Date() },
    );
    this.eventEmitter.emit(
      SHIPMENT_DELIVERED,
      new ShipmentEvent(saved, carrier.id),
    );
    return saved;
  }

  async confirmDelivery(shipmentId: string, shipper: User): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);

    if (shipment.shipperId !== shipper.id && shipper.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the shipper can confirm delivery');
    }
    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.COMPLETED,
      shipper.role,
    );

    // Release is idempotent (a RELEASED payment is a no-op), so a retry after
    // a failed save below completes the shipment instead of erroring.
    await this.paymentsService.releaseEscrowForShipment(shipmentId);
    const saved = await this.transitionAtomically(
      shipmentId,
      ShipmentStatus.DELIVERED,
      ShipmentStatus.COMPLETED,
      shipper.id,
    );
    this.eventEmitter.emit(
      SHIPMENT_COMPLETED,
      new ShipmentEvent(saved, shipper.id),
    );
    return saved;
  }

  /**
   * Conditional status update plus history row in one transaction. Only the
   * request that wins the `WHERE status = from` race proceeds; others get 409.
   */
  private async transitionAtomically(
    shipmentId: string,
    from: ShipmentStatus,
    to: ShipmentStatus,
    changedById: string,
    extra: Partial<Shipment> = {},
  ): Promise<Shipment> {
    return this.shipmentRepo.manager.transaction(async (manager) => {
      const result = await manager.update(
        Shipment,
        { id: shipmentId, status: from },
        { ...extra, status: to },
      );
      if (result.affected !== 1) {
        throw new ConflictException(
          `Shipment is no longer in ${from} status`,
        );
      }
      await manager.save(
        this.historyRepo.create({
          shipmentId,
          fromStatus: from,
          toStatus: to,
          changedById,
          reason: null,
        }),
      );
      return manager.findOneOrFail(Shipment, { where: { id: shipmentId } });
    });
  }

  /**
   * Cancels a shipment, refunding escrow and retaining a tiered
   * cancellation fee.
   *
   * Shipper and admin cancellations use the status-based fee tier (free
   * while PENDING, 10% once a carrier has accepted, 25% while IN_TRANSIT,
   * and free for an admin cancelling a disputed shipment). Carrier-
   * initiated cancellations are always fee-free. The fee is stamped on
   * the shipment and surfaced on every shipment read via
   * `shipment.cancellationFee`.
   *
   * Ordering matters: the fee is computed before the settlement so a failing
   * chain call leaves the shipment — and its recorded fee — untouched.
   *
   * A `DISPUTED` shipment is settled through the dispute path, which refunds
   * in full; `refundEscrowForShipment` would be rejected by the contract for
   * a non-`Funded` escrow. Its fee tier is 0 (see `CancellationFeeService`),
   * so the shipper is made whole either way.
   */
  async cancel(
    shipmentId: string,
    user: User,
    reason?: string,
  ): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);

    const isShipper = shipment.shipperId === user.id;
    const isCarrier = shipment.carrierId === user.id;
    const isAdmin = user.role === UserRole.ADMIN;

    if (!isShipper && !isCarrier && !isAdmin) {
      throw new ForbiddenException('Not authorised to cancel this shipment');
    }
    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.CANCELLED,
      user.role,
    );

    await this.paymentsService.assertCanCancelShipment(shipmentId);

    const previousStatus = shipment.status;
    const cancellationFee = this.cancellationFeeService.applyTo(
      shipment,
      user.role,
      previousStatus,
    );

    if (previousStatus === ShipmentStatus.DISPUTED) {
      await this.paymentsService.resolveEscrowDisputeForShipment(
        shipmentId,
        false,
      );
    } else {
      await this.paymentsService.refundEscrowForShipment(
        shipmentId,
        cancellationFee,
      );
    }

    shipment.status = ShipmentStatus.CANCELLED;
    const saved = await this.shipmentRepo.save(shipment);
    await this.recordHistory(
      shipmentId,
      previousStatus,
      ShipmentStatus.CANCELLED,
      user.id,
      reason,
    );
    this.eventEmitter.emit(
      SHIPMENT_CANCELLED,
      new ShipmentEvent(saved, user.id, reason),
    );
    return saved;
  }

  async raiseDispute(
    shipmentId: string,
    user: User,
    reason?: string,
  ): Promise<Shipment> {
    const shipment = await this.findOne(shipmentId);

    const isParty =
      shipment.shipperId === user.id ||
      shipment.carrierId === user.id ||
      user.role === UserRole.ADMIN;
    if (!isParty)
      throw new ForbiddenException('Not authorised to raise a dispute');

    this.assertTransitionAllowed(
      shipment.status,
      ShipmentStatus.DISPUTED,
      user.role,
    );

    await this.paymentsService.raiseEscrowDisputeForShipment(shipmentId);
    const previousStatus = shipment.status;
    shipment.status = ShipmentStatus.DISPUTED;
    const saved = await this.shipmentRepo.save(shipment);
    await this.recordHistory(
      shipmentId,
      previousStatus,
      ShipmentStatus.DISPUTED,
      user.id,
      reason,
    );
    this.eventEmitter.emit(
      SHIPMENT_DISPUTED,
      new ShipmentEvent(saved, user.id, reason),
    );
    return saved;
  }

  async resolveDispute(
    shipmentId: string,
    admin: User,
    resolution?: ShipmentStatus.COMPLETED | ShipmentStatus.CANCELLED,
    reason?: string,
  ): Promise<Shipment> {
    if (!resolution) {
      throw new BadRequestException('Dispute resolution is required');
    }

    const shipment = await this.findOne(shipmentId);
    this.assertTransitionAllowed(shipment.status, resolution, admin.role);

    await this.paymentsService.resolveEscrowDisputeForShipment(
      shipmentId,
      resolution === ShipmentStatus.COMPLETED,
    );
    shipment.status = resolution;
    const saved = await this.shipmentRepo.save(shipment);
    await this.recordHistory(
      shipmentId,
      ShipmentStatus.DISPUTED,
      resolution,
      admin.id,
      reason,
    );
    this.eventEmitter.emit(
      SHIPMENT_DISPUTE_RESOLVED,
      new ShipmentEvent(saved, admin.id, reason),
    );
    return saved;
  }

  // ── Analytics ────────────────────────────────────────────────────────────────

  async getAnalytics(user: User, query: AnalyticsQueryDto) {
    const qb = this.shipmentRepo.createQueryBuilder('s');

    if (user.role === UserRole.SHIPPER) {
      qb.where('s.shipper_id = :uid', { uid: user.id });
    }

    if (query.from && query.to) {
      qb.andWhere('s.created_at BETWEEN :from AND :to', {
        from: new Date(query.from),
        to: resolveToDate(query.to),
      });
    } else if (query.from) {
      qb.andWhere('s.created_at >= :from', { from: new Date(query.from) });
    } else if (query.to) {
      qb.andWhere('s.created_at <= :to', { to: resolveToDate(query.to) });
    }

    // Counts by status
    const byStatus = await qb
      .clone()
      .select('s.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('s.status')
      .getRawMany<{ status: ShipmentStatus; count: string }>();

    const statusCounts = Object.fromEntries(
      byStatus.map(({ status, count }) => [status, Number(count)]),
    ) as Record<ShipmentStatus, number>;

    // Total revenue from COMPLETED shipments
    const revenueRow = await qb
      .clone()
      .andWhere('s.status = :completed', {
        completed: ShipmentStatus.COMPLETED,
      })
      .select('COALESCE(SUM(CAST(s.price AS numeric)), 0)', 'total')
      .getRawOne<{ total: string }>();

    const totalRevenue = Number(revenueRow?.total ?? 0);

    // Daily counts for last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const dailyRows = await qb
      .clone()
      .andWhere('s.created_at >= :since', { since: thirtyDaysAgo })
      .select("DATE_TRUNC('day', s.created_at)", 'day')
      .addSelect('COUNT(*)', 'count')
      .groupBy("DATE_TRUNC('day', s.created_at)")
      .orderBy("DATE_TRUNC('day', s.created_at)", 'ASC')
      .getRawMany<{ day: string; count: string }>();

    const dailyTrends = fillDailyTrends(
      dailyRows.map(({ day, count }) => ({
        date: new Date(day).toISOString().slice(0, 10),
        count: Number(count),
      })),
    );

    return { statusCounts, totalRevenue, dailyTrends };
  }

  private buildExportQuery(user: User): SelectQueryBuilder<Shipment> {
    const queryBuilder = this.shipmentRepo
      .createQueryBuilder('shipment')
      .select([
        'shipment.id AS "id"',
        'shipment.trackingNumber AS "trackingNumber"',
        'shipment.shipperId AS "shipperId"',
        'shipment.carrierId AS "carrierId"',
        'shipment.origin AS "origin"',
        'shipment.destination AS "destination"',
        'shipment.cargoDescription AS "cargoDescription"',
        'shipment.weightKg AS "weightKg"',
        'shipment.volumeCbm AS "volumeCbm"',
        'shipment.price AS "price"',
        'shipment.currency AS "currency"',
        'shipment.status AS "status"',
        'shipment.pickupDate AS "pickupDate"',
        'shipment.estimatedDeliveryDate AS "estimatedDeliveryDate"',
        'shipment.actualDeliveryDate AS "actualDeliveryDate"',
        'shipment.createdAt AS "createdAt"',
        'shipment.updatedAt AS "updatedAt"',
      ])
      .orderBy('shipment.createdAt', 'DESC');

    if (user.role === UserRole.SHIPPER) {
      queryBuilder.where('shipment.shipperId = :shipperId', {
        shipperId: user.id,
      });
    }

    return queryBuilder;
  }

  private createCsvExportStream(rowStream: Readable): Readable {
    let wroteHeader = false;

    const transformer = new Transform({
      writableObjectMode: true,
      transform: (chunk: ShipmentExportRow, _encoding, callback) => {
        const row = this.normalizeExportRow(chunk);
        const lines: string[] = [];

        if (!wroteHeader) {
          lines.push(`${this.exportColumns.join(',')}\n`);
          wroteHeader = true;
        }

        lines.push(
          `${this.exportColumns
            .map((column) => this.escapeCsvValue(row[column]))
            .join(',')}\n`,
        );

        callback(null, lines.join(''));
      },
      flush: (callback) => {
        if (!wroteHeader) {
          callback(null, `${this.exportColumns.join(',')}\n`);
          return;
        }

        callback();
      },
    });

    return this.pipeExportRows(rowStream, transformer);
  }

  private createJsonExportStream(rowStream: Readable): Readable {
    let isFirstRow = true;

    const transformer = new Transform({
      writableObjectMode: true,
      transform: (chunk: ShipmentExportRow, _encoding, callback) => {
        const row = this.normalizeExportRow(chunk);
        const prefix = isFirstRow ? '[' : ',';
        isFirstRow = false;
        callback(null, `${prefix}${JSON.stringify(row)}`);
      },
      flush: (callback) => {
        callback(null, isFirstRow ? '[]' : ']');
      },
    });

    return this.pipeExportRows(rowStream, transformer);
  }

  private pipeExportRows(rowStream: Readable, transformer: Transform): Readable {
    // Readable.pipe() does not forward source errors to its destination. Forward
    // them explicitly, and release the query stream if the consumer goes away.
    rowStream.once('error', (error) => transformer.destroy(error));
    transformer.once('close', () => {
      if (!rowStream.destroyed) rowStream.destroy();
    });
    return rowStream.pipe(transformer);
  }

  private normalizeExportRow(row: ShipmentExportRow): Record<string, string> {
    return this.exportColumns.reduce<Record<string, string>>(
      (accumulator, column) => {
        accumulator[column] = this.formatExportValue(row[column]);
        return accumulator;
      },
      {},
    );
  }

  private formatExportValue(value: ShipmentExportValue): string {
    if (value === null || value === undefined) {
      return '';
    }

    if (value instanceof Date) {
      return value.toISOString();
    }

    return String(value);
  }

  private escapeCsvValue(value: string): string {
    // Prevent CSV formula injection by prefixing dangerous characters
    // See: https://owasp.org/www-community/attacks/CSV_Injection
    let sanitized = value;
    if (/^[=+\-@\t\r]/.test(value)) {
      sanitized = `'${value}`;
    }

    const escapedValue = sanitized.replace(/"/g, '""');
    if (/[",\r\n]/.test(sanitized)) {
      return `"${escapedValue}"`;
    }

    return escapedValue;
  }
}
