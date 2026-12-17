import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { TwoFactorService } from './two-factor.service';
import { UsersService } from '../users/users.service';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

class ReauthDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;
}

class VerifyTwoFactorDto {
  @IsString()
  @IsNotEmpty()
  challengeToken: string;

  @IsString()
  @IsNotEmpty()
  code: string;
}

@ApiTags('auth')
@Controller('auth/2fa')
export class TwoFactorController {
  constructor(
    private readonly authService: AuthService,
    private readonly twoFactorService: TwoFactorService,
    private readonly usersService: UsersService,
  ) {}

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Whether 2FA is enabled for the current user' })
  async status(@CurrentUser() user: User) {
    return { enabled: await this.twoFactorService.isEnabled(user.id) };
  }

  @Post('enable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Enable 2FA (requires current password)' })
  async enable(@CurrentUser() user: User, @Body() dto: ReauthDto) {
    await this.reauthenticate(user.id, dto.currentPassword);
    await this.twoFactorService.enable(user.id);
    return { enabled: true, message: 'Two-factor authentication enabled' };
  }

  @Post('disable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Disable 2FA (requires current password)' })
  async disable(@CurrentUser() user: User, @Body() dto: ReauthDto) {
    await this.reauthenticate(user.id, dto.currentPassword);
    await this.twoFactorService.disable(user.id);
    return { enabled: false, message: 'Two-factor authentication disabled' };
  }

  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a 2FA login with the emailed code' })
  async verify(
    @Body() dto: VerifyTwoFactorDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.completeTwoFactorLogin(
      dto.challengeToken,
      dto.code,
    );
    res.cookie('auth_token', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
    });
    return result;
  }

  private async reauthenticate(
    userId: string,
    password: string,
  ): Promise<void> {
    const base = await this.usersService.findOne(userId);
    const user = await this.usersService.findByEmail(base.email);
    if (
      !user ||
      !(await this.usersService.verifyPassword(password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Current password is incorrect');
    }
  }
}
