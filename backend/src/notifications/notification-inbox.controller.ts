import { Controller, DefaultValuePipe, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { NotificationInboxService } from './notification-inbox.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationInboxController {
  constructor(private readonly inbox: NotificationInboxService) {}

  @Get()
  list(@CurrentUser() user: User, @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    return this.inbox.list(user.id, Math.max(page, 1));
  }

  @Patch('read-all')
  @HttpCode(204)
  markAllRead(@CurrentUser() user: User) {
    return this.inbox.markAllRead(user.id);
  }

  @Patch(':id/read')
  @HttpCode(204)
  markRead(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.markRead(user.id, id);
  }
}
