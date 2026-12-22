import { randomUUID } from 'crypto';
import { and, eq, lt } from 'drizzle-orm';
import { db, schema, sqlite } from '../db';
import { generateRefreshToken, deriveNextRefreshToken, hashRefreshToken } from '../utils/tokens';

export const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Two tabs can refresh with the same cookie at once; only later replays count as theft
const REUSE_GRACE_MS = 10 * 1000;

function insertSession(userId: string, familyId: string, token: string): string {
  const id = randomUUID();
  const now = Date.now();
  db.insert(schema.refreshSessions).values({
    id,
    userId,
    tokenHash: hashRefreshToken(token),
    familyId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + REFRESH_SESSION_TTL_MS).toISOString(),
  }).run();
  return id;
}

function findSession(token: string) {
  return db.select().from(schema.refreshSessions)
    .where(eq(schema.refreshSessions.tokenHash, hashRefreshToken(token)))
    .get();
}

function revokeFamily(familyId: string): void {
  db.delete(schema.refreshSessions).where(eq(schema.refreshSessions.familyId, familyId)).run();
}

// Starts a new session family and returns its refresh token
export function createSession(userId: string): { refreshToken: string; familyId: string } {
  pruneExpiredSessions();
  const refreshToken = generateRefreshToken();
  const familyId = randomUUID();
  insertSession(userId, familyId, refreshToken);
  return { refreshToken, familyId };
}

// Revocation deletes a family's rows. Rotation keeps them, so any row means the session is live.
export function isSessionActive(userId: string, familyId: string): boolean {
  return !!db.select({ id: schema.refreshSessions.id }).from(schema.refreshSessions)
    .where(and(eq(schema.refreshSessions.familyId, familyId), eq(schema.refreshSessions.userId, userId)))
    .get();
}

// Exchanges a refresh token for the next one in its family. Returns null if it is
// unknown, expired or replayed; a replay also revokes the whole family.
export function rotateSession(presentedToken: string): RotatedSession | null {
  return rotate(presentedToken);
}

type RotatedSession = { userId: string; familyId: string; refreshToken: string };

const rotate = sqlite.transaction((presentedToken: string): RotatedSession | null => {
  const now = new Date();
  let token = presentedToken;
  let session = findSession(token);
  if (!session || new Date(session.expiresAt) < now) return null;

  if (session.usedAt) {
    if (now.getTime() - new Date(session.usedAt).getTime() >= REUSE_GRACE_MS) {
      revokeFamily(session.familyId);
      return null;
    }
    // Within the grace window: hand out the family's newest token
    while (session?.usedAt) {
      token = deriveNextRefreshToken(token);
      session = findSession(token);
    }
    return session ? { userId: session.userId, familyId: session.familyId, refreshToken: token } : null;
  }

  const nextToken = deriveNextRefreshToken(token);
  const nextId = insertSession(session.userId, session.familyId, nextToken);
  db.update(schema.refreshSessions)
    .set({ usedAt: now.toISOString(), replacedBy: nextId })
    .where(eq(schema.refreshSessions.id, session.id))
    .run();
  return { userId: session.userId, familyId: session.familyId, refreshToken: nextToken };
});

// Revokes the session family a refresh token belongs to (logout)
export function revokeSession(token: unknown): void {
  if (typeof token !== 'string') return;
  const session = findSession(token);
  if (session) revokeFamily(session.familyId);
}

export function revokeUserSessions(userId: string): void {
  db.delete(schema.refreshSessions).where(eq(schema.refreshSessions.userId, userId)).run();
}

export function pruneExpiredSessions(): void {
  db.delete(schema.refreshSessions)
    .where(lt(schema.refreshSessions.expiresAt, new Date().toISOString()))
    .run();
}
