import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Review } from './entities/review.entity';
import { CreateReviewDto } from './dto/create-review.dto';
import { Shipment } from '../shipments/entities/shipment.entity';
import { ShipmentStatus } from '../common/enums/shipment-status.enum';
import { User } from '../users/entities/user.entity';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepo: Repository<Review>,
    @InjectRepository(Shipment)
    private readonly shipmentRepo: Repository<Shipment>,
  ) {}

  async create(
    shipmentId: string,
    reviewer: User,
    dto: CreateReviewDto,
  ): Promise<Review> {
    const shipment = await this.shipmentRepo.findOne({
      where: { id: shipmentId },
    });
    if (!shipment) throw new BadRequestException('Shipment not found');

    if (shipment.status !== ShipmentStatus.COMPLETED) {
      throw new BadRequestException(
        'Reviews can only be left for completed shipments',
      );
    }

    const isShipper = shipment.shipperId === reviewer.id;
    const isCarrier = shipment.carrierId === reviewer.id;
    if (!isShipper && !isCarrier) {
      throw new ForbiddenException(
        'Only parties to the shipment can leave a review',
      );
    }

    const existing = await this.reviewRepo.findOne({
      where: { shipmentId, reviewerId: reviewer.id },
    });
    if (existing)
      throw new ConflictException('You have already reviewed this shipment');

    // Shipper reviews carrier, carrier reviews shipper
    const revieweeId = isShipper ? shipment.carrierId! : shipment.shipperId;

    const review = this.reviewRepo.create({
      shipmentId,
      reviewerId: reviewer.id,
      revieweeId,
      rating: dto.rating,
      comment: dto.comment ?? null,
    });

    return this.reviewRepo.save(review);
  }

  async listForCarrier(carrierId: string, page = 1, limit = 20) {
    const take = Math.min(Math.max(limit, 1), 100);
    const [rows, total] = await this.reviewRepo.findAndCount({
      where: { revieweeId: carrierId },
      relations: ['reviewer'],
      order: { createdAt: 'DESC' },
      skip: (Math.max(page, 1) - 1) * take,
      take,
    });
    const { averageRating } = await this.getAverageRating(carrierId);
    const data = rows.map((r) => ({
      id: r.id,
      reviewerId: r.reviewerId,
      reviewerName: `${r.reviewer?.firstName ?? ''} ${r.reviewer?.lastName ?? ''}`.trim(),
      rating: r.rating,
      comment: r.comment ?? '',
      createdAt: r.createdAt,
    }));
    return { data, total, averageRating, page, totalPages: Math.ceil(total / take) };
  }

  /** Public profile: no email or wallet. */
  async getCarrierProfile(carrierId: string) {
    const user = await this.reviewRepo.manager
      .getRepository(User)
      .findOne({ where: { id: carrierId } });
    if (!user) throw new NotFoundException('Carrier not found');
    const completedJobs = await this.shipmentRepo.count({
      where: { carrierId, status: ShipmentStatus.COMPLETED },
    });
    const rating = await this.getAverageRating(carrierId);
    return { id: user.id, firstName: user.firstName, lastName: user.lastName, completedJobs, ...rating };
  }

  async getAverageRating(
    userId: string,
  ): Promise<{ averageRating: number; totalReviews: number }> {
    const result = await this.reviewRepo
      .createQueryBuilder('r')
      .where('r.reviewee_id = :userId', { userId })
      .select('AVG(CAST(r.rating AS numeric))', 'avg')
      .addSelect('COUNT(*)', 'count')
      .getRawOne<{ avg: string | null; count: string }>();

    return {
      averageRating: result?.avg
        ? Math.round(Number(result.avg) * 100) / 100
        : 0,
      totalReviews: Number(result?.count ?? 0),
    };
  }
}
