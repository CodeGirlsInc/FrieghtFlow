import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { hashToken } from '../auth/token-hash.util';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const existing = await this.usersRepository.findOne({
      where: { email: createUserDto.email },
    });
    if (existing) {
      throw new ConflictException('Email already in use');
    }
    const passwordHash = await bcrypt.hash(createUserDto.password, 12);
    const user = this.usersRepository.create({
      email: createUserDto.email,
      passwordHash,
      firstName: createUserDto.firstName,
      lastName: createUserDto.lastName,
      role: createUserDto.role,
    });
    return this.usersRepository.save(user);
  }

  async findAll(): Promise<User[]> {
    return this.usersRepository.find();
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .addSelect('user.refreshToken')
      .where('user.email = :email', { email })
      .getOne();
  }

  async findByVerificationToken(token: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { verificationToken: hashToken(token) },
    });
  }

  async verifyPassword(plainPassword: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainPassword, hash);
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto & { walletAddress?: string | null },
  ): Promise<User> {
    const user = await this.findOne(id);
    if (updateUserDto.password) {
      user.passwordHash = await bcrypt.hash(updateUserDto.password, 12);
    }
    Object.assign(user, {
      ...(updateUserDto.firstName && { firstName: updateUserDto.firstName }),
      ...(updateUserDto.lastName && { lastName: updateUserDto.lastName }),
      ...(updateUserDto.email && { email: updateUserDto.email }),
      ...(updateUserDto.role && { role: updateUserDto.role }),
      ...(updateUserDto.walletAddress !== undefined && {
        walletAddress: updateUserDto.walletAddress,
      }),
    });
    return this.usersRepository.save(user);
  }

  /**
   * Stores a new refresh-token hash. When `expectedPreviousHash` is given the
   * write is a compare-and-set in the database, so two backend instances
   * racing to rotate the same token cannot both succeed: the loser gets an
   * UnauthorizedException instead of silently overwriting the winner.
   */
  async updateRefreshToken(
    id: string,
    refreshToken: string | null,
    expectedPreviousHash?: string,
  ): Promise<void> {
    let hashedToken: string | null = null;
    if (refreshToken) {
      hashedToken = await bcrypt.hash(refreshToken, 10);
    }
    if (expectedPreviousHash === undefined) {
      await this.usersRepository.update(id, { refreshToken: hashedToken });
      return;
    }
    const result = await this.usersRepository
      .createQueryBuilder()
      .update(User)
      .set({ refreshToken: hashedToken })
      .where('id = :id AND refresh_token = :expectedPreviousHash', {
        id,
        expectedPreviousHash,
      })
      .execute();
    if (!result.affected) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async updateVerificationToken(
    id: string,
    token: string | null,
    expiry: Date | null,
  ): Promise<void> {
    await this.usersRepository.update(id, {
      verificationToken: token ? hashToken(token) : null,
      verificationTokenExpiry: expiry,
    });
  }

  async markEmailVerified(id: string): Promise<void> {
    await this.usersRepository.update(id, {
      isEmailVerified: true,
      verificationToken: null,
      verificationTokenExpiry: null,
    });
  }

  async findByResetToken(token: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.resetPasswordToken')
      .where('user.resetPasswordToken = :token', {
        token: hashToken(token),
      })
      .getOne();
  }

  async setResetToken(id: string, token: string, expiry: Date): Promise<void> {
    await this.usersRepository.update(id, {
      resetPasswordToken: hashToken(token),
      resetPasswordExpiry: expiry,
    });
  }

  async clearResetToken(id: string): Promise<void> {
    await this.usersRepository.update(id, {
      resetPasswordToken: null,
      resetPasswordExpiry: null,
    });
  }

  async remove(id: string): Promise<void> {
    const user = await this.findOne(id);
    await this.usersRepository.remove(user);
  }
}
