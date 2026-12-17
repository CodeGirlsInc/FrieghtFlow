import { createHash } from 'node:crypto';

/** SHA-256 hex digest. Only this is stored for verification/reset tokens. */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}
