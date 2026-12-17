import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { IsStellarEd25519PublicKey } from '../common/validators/is-stellar-ed25519-public-key.decorator';
import { User } from '../users/entities/user.entity';
import { CurrentUser } from './decorators/current-user.decorator';
import { WalletLinkService } from './wallet-link.service';

class WalletChallengeDto {
  @IsString()
  @IsStellarEd25519PublicKey()
  address: string;
}

class WalletVerifyDto {
  @IsString()
  @IsNotEmpty()
  token: string;

  @IsString()
  @IsNotEmpty()
  signature: string;
}

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth/wallet')
export class WalletLinkController {
  constructor(private readonly walletLink: WalletLinkService) {}

  @Post('challenge')
  @HttpCode(HttpStatus.OK)
  challenge(@CurrentUser() user: User, @Body() dto: WalletChallengeDto) {
    return this.walletLink.createChallenge(user.id, dto.address);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(@CurrentUser() user: User, @Body() dto: WalletVerifyDto) {
    return this.walletLink.verify(user.id, dto.token, dto.signature);
  }
}
