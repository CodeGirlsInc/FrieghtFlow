import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UserRole } from '../../common/enums/role.enum';

/** Blocks state-changing routes for users who have not verified their email. */
@Injectable()
export class VerifiedEmailGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { role: UserRole; isEmailVerified?: boolean } }>();
    if (user?.role === UserRole.ADMIN || user?.isEmailVerified) {
      return true;
    }
    throw new ForbiddenException(
      'Please verify your email address before performing this action',
    );
  }
}
