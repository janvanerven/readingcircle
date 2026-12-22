import crypto from 'crypto';
import { JWT_REFRESH_SECRET } from '../config';

export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// Each refresh token determines its successor, so concurrent refreshes with the
// same token (two tabs) end up with the same new token without storing it in plain text
export function deriveNextRefreshToken(token: string): string {
  return crypto.createHmac('sha256', JWT_REFRESH_SECRET).update(token).digest('hex');
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateMagicLinkToken(): string {
  return crypto.randomBytes(32).toString('hex');
}
