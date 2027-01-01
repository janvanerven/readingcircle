import { randomUUID } from 'crypto';
import { sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { AppError } from '../middleware/error';
import { isValidUsername } from '../utils/validation';

/** Finds who a name in an old list belongs to, also when they have since been removed (and renamed). */
export function findMemberByName(name: string): string | undefined {
  const find = (username: string) => db.select({ id: schema.users.id }).from(schema.users)
    .where(sql`lower(${schema.users.username}) = lower(${username})`).get()?.id;
  return find(name) ?? find(`${name} (removed)`);
}

export function checkFormerMemberName(name: string): void {
  if (!isValidUsername(name)) throw new AppError(400, `"${name}" cannot be used as a name`);
}

/** A former member: a name for the history, with no way to log in. */
export function addFormerMember(name: string): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.insert(schema.users).values({
    id, username: name, email: '', passwordHash: '!',
    isAdmin: false, isTemporary: false, disabledAt: now, createdAt: now, updatedAt: now,
  }).run();
  return id;
}
