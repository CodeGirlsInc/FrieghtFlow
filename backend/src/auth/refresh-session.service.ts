import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { RefreshSession } from './entities/refresh-session.entity';

@Injectable()
export class RefreshSessionService {
  constructor(
    @InjectRepository(RefreshSession)
    private readonly repo: Repository<RefreshSession>,
  ) {}

  async create(
    userId: string,
    rawToken: string,
    userAgent: string | null = null,
  ): Promise<RefreshSession> {
    return this.repo.save(
      this.repo.create({
        userId,
        tokenHash: this.hash(rawToken),
        userAgent,
      }),
    );
  }

  findActive(userId: string, rawToken: string): Promise<RefreshSession | null> {
    return this.repo.findOne({
      where: {
        userId,
        tokenHash: this.hash(rawToken),
        revokedAt: IsNull(),
      },
    });
  }

  /** Swap the session's token hash; false if another request rotated first. */
  async rotate(session: RefreshSession, newRawToken: string): Promise<boolean> {
    const result = await this.repo.update(
      {
        id: session.id,
        tokenHash: session.tokenHash,
        revokedAt: IsNull(),
      },
      { tokenHash: this.hash(newRawToken), lastUsedAt: new Date() },
    );
    return result.affected === 1;
  }

  async revokeByToken(userId: string, rawToken: string): Promise<void> {
    await this.repo.update(
      { userId, tokenHash: this.hash(rawToken), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async revokeAll(userId: string): Promise<void> {
    await this.repo.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  listActive(userId: string): Promise<RefreshSession[]> {
    return this.repo.find({
      where: { userId, revokedAt: IsNull() },
      order: { lastUsedAt: 'DESC' },
    });
  }

  private hash(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }
}
