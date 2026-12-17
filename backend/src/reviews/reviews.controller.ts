import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('shipments')
@ApiBearerAuth()
@Controller('shipments')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post(':id/review')
  @ApiOperation({ summary: 'Leave a review for a completed shipment' })
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewsService.create(id, user, dto);
  }
}

@ApiTags('carriers')
@ApiBearerAuth()
@Controller('carriers')
export class CarrierReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get(':id/profile')
  @ApiOperation({ summary: 'Public carrier profile' })
  getProfile(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.getCarrierProfile(id);
  }

  @Get(':id/reviews')
  @ApiOperation({ summary: 'Paginated reviews for a carrier' })
  getReviews(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reviewsService.listForCarrier(id, Number(page) || 1, Number(limit) || 20);
  }
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UserRatingController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get(':id/rating')
  @ApiOperation({ summary: 'Get average rating for a user' })
  getRating(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.getAverageRating(id);
  }
}
