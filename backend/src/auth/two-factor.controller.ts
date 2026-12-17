import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsString, Length } from 'class-validator';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { TwoFactorLoginService } from './two-factor-login.service';
import { User } from '../users/entities/user.entity';

class VerifyTwoFactorDto {
  @IsString()
  @IsNotEmpty()
  challengeToken: string;

  @IsString()
  @Length(6, 6)
  code: string;
}

class PasswordDto {
  @IsString()
  @IsNotEmpty()
  password: string;
}

@ApiTags('auth')
@Controller('auth/2fa')
@Throttle({ auth: { limit: 5, ttl: 60_000 } })
export class TwoFactorController {
  constructor(
    private readonly twoFactorLogin: TwoFactorLoginService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  status(@CurrentUser() user: User) {
    return this.twoFactorLogin.status(user.id);
  }

  @Post('enable')
  @HttpCode(HttpStatus.OK)
  enable(@CurrentUser() user: User, @Body() dto: PasswordDto) {
    return this.twoFactorLogin.setEnabled(user, dto.password, true);
  }

  @Post('disable')
  @HttpCode(HttpStatus.OK)
  disable(@CurrentUser() user: User, @Body() dto: PasswordDto) {
    return this.twoFactorLogin.setEnabled(user, dto.password, false);
  }

  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(@Body() dto: VerifyTwoFactorDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.twoFactorLogin.verify(dto.challengeToken, dto.code);
    const result = await this.authService.login(user);
    res.cookie('auth_token', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
    });
    return result;
  }
}
