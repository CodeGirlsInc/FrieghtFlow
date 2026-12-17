import { Injectable, Logger } from '@nestjs/common';
import { Connection } from 'typeorm';

export interface HealthCheck {
  status: 'ok' | 'degraded';
  checks: Record<string, 'up' | 'down'>;
}

export interface ReadyCheck {
  status: 'ready' | 'not_ready';
  checks: Record<string, 'up' | 'down' | 'disabled'>;
}

/**
 * Liveness/readiness probes for container orchestrators and load balancers.
 *
 * Both endpoints are `@Public()` — they must never require a JWT, so a
 * healthy-but-unauthenticated probe can always distinguish "the process is
 * running" from "the process can serve traffic".
 *
 * The readiness check pings the database with a real `SELECT 1` rather than
 * trusting TypeORM's `isConnected` flag: a stale/pooled connection that the
 * driver has not actually validated would otherwise report ready while the
 * first real query fails.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly connection: Connection) {}

  async getHealth(): Promise<HealthCheck> {
    const db = await this.checkDatabase();
    return {
      status: db ? 'ok' : 'degraded',
      checks: { database: db ? 'up' : 'down' },
    };
  }

  async getReady(): Promise<ReadyCheck> {
    const db = await this.checkDatabase();
    const soroban = await this.checkSoroban();
    return {
      status: db && soroban !== 'down' ? 'ready' : 'not_ready',
      checks: { database: db ? 'up' : 'down', soroban },
    };
  }

  private sorobanCache: { at: number; result: 'up' | 'down' } | null = null;

  /** Cheap getLatestLedger probe, cached for 15 s with a 3 s timeout. */
  private async checkSoroban(): Promise<'up' | 'down' | 'disabled'> {
    const rpcUrl = process.env.SOROBAN_RPC_URL;
    if (process.env.SOROBAN_ENABLED !== 'true' || !rpcUrl) return 'disabled';
    if (this.sorobanCache && Date.now() - this.sorobanCache.at < 15_000) {
      return this.sorobanCache.result;
    }
    let result: 'up' | 'down' = 'down';
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestLedger' }),
        signal: AbortSignal.timeout(3_000),
      });
      result = res.ok ? 'up' : 'down';
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Health check Soroban probe failed: ${message}`);
    }
    this.sorobanCache = { at: Date.now(), result };
    return result;
  }

  private async checkDatabase(): Promise<boolean> {
    if (!this.connection.isConnected) return false;
    try {
      await this.connection.query('SELECT 1');
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Health check database probe failed: ${message}`);
      return false;
    }
  }
}