import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { deleteMeta, getMeta, setMeta } from './settings';

/**
 * The way in for the Technical Admin. A code exists only when someone asks for one on the server
 * (scripts/backup-code.ts): whoever has a shell there controls the app anyway. It works once,
 * for ten minutes, and only its hash is stored.
 *
 * It opens a set-up session, which is not a member's login: it is kept in memory, reaches only
 * /api/technical and ends after an hour or at a restart.
 */
export const BACKUP_CODE_KEY = 'backupCode';
const LAST_SIGN_IN_KEY = 'backupCode.lastSignIn';

export const BACKUP_CODE_TTL_MS = 10 * 60 * 1000;
export const SETUP_SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_WRONG_CODES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

// Without the letters and digits that are easily mistaken for one another
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Makes a new code and replaces any that was waiting. */
export function createBackupCode(): string {
  const code = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  setMeta(BACKUP_CODE_KEY, { hash: sha256(code), expiresAt: Date.now() + BACKUP_CODE_TTL_MS });
  return code.match(/.{4}/g)!.join('-');
}

/** A restart takes away a code that was waiting. */
export function discardBackupCode(): void {
  deleteMeta(BACKUP_CODE_KEY);
}

interface SignIn { at: string; ip: string }
interface SetupSession { expiresAt: number; previousSignIn: SignIn | null }

const sessions = new Map<string, SetupSession>();
const wrongCodes = new Map<string, { count: number; until: number }>();

function dropExpired(now: number): void {
  for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key);
  for (const [key, entry] of wrongCodes) if (entry.until <= now) wrongCodes.delete(key);
}

export type CodeResult = { token: string } | 'wrong' | 'locked';

/** Exchanges a code for a set-up session. Five wrong codes shut a visitor out for a quarter of an hour. */
export function signInWithCode(code: string, ip: string): CodeResult {
  const now = Date.now();
  dropExpired(now);
  const attempts = wrongCodes.get(ip);
  if (attempts && attempts.count >= MAX_WRONG_CODES) return 'locked';

  const waiting = getMeta<{ hash: string; expiresAt: number }>(BACKUP_CODE_KEY);
  // Compared even when no code is waiting, so that the answer takes as long either way
  const matches = timingSafeEqual(Buffer.from(sha256(normalize(code))), Buffer.from(waiting?.hash ?? sha256(randomBytes(16).toString('hex'))));
  // Whoever deletes the code has used it
  if (!waiting || !matches || waiting.expiresAt <= now || !deleteMeta(BACKUP_CODE_KEY)) {
    wrongCodes.set(ip, { count: (attempts?.count ?? 0) + 1, until: now + LOCKOUT_MS });
    console.warn(`Technical Admin: wrong or expired backup code from ${ip}`);
    return 'wrong';
  }

  wrongCodes.delete(ip);
  const token = randomBytes(32).toString('hex');
  sessions.set(sha256(token), { expiresAt: now + SETUP_SESSION_TTL_MS, previousSignIn: getMeta<SignIn>(LAST_SIGN_IN_KEY) });
  setMeta(LAST_SIGN_IN_KEY, { at: new Date(now).toISOString(), ip } satisfies SignIn);
  console.log(`Technical Admin: signed in with a backup code from ${ip}`);
  return { token };
}

export function getSetupSession(token: unknown): SetupSession | null {
  if (typeof token !== 'string' || !token) return null;
  const session = sessions.get(sha256(token));
  return session && session.expiresAt > Date.now() ? session : null;
}

export function endSetupSession(token: unknown): void {
  if (typeof token === 'string') sessions.delete(sha256(token));
}
