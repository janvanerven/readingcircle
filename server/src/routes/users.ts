import { randomBytes } from 'crypto';
import express, { Router, Request, Response, NextFunction } from 'express';
import { authenticate, requireAdmin, requireSetupComplete } from '../middleware/auth';
import { db, schema, sqlite } from '../db';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { AppError } from '../middleware/error';
import { revokeUserSessions } from '../services/sessions';
import { AVATAR_MAX_BYTES, type AvatarsResponse } from '@readingcircle/shared';
import { createPasswordReset, removedUsername } from '../services/auth';
import { getPasswordResetUrl } from '../services/email';

export const userRoutes = Router();

userRoutes.use(authenticate);
userRoutes.use(requireSetupComplete);

// List all circle members (basic info — email only visible to admins).
// Removed members are left out unless an admin asks for them with ?includeDisabled=true.
userRoutes.get('/', (req: Request, res: Response) => {
  const users = db.select({
    id: schema.users.id,
    username: schema.users.username,
    email: schema.users.email,
    isAdmin: schema.users.isAdmin,
    isTemporary: schema.users.isTemporary,
    createdAt: schema.users.createdAt,
    disabledAt: schema.users.disabledAt,
  }).from(schema.users).all().map(({ disabledAt, ...u }) => ({ ...u, disabled: !!disabledAt }));

  if (!req.user?.isAdmin) {
    res.json(users.filter(u => !u.disabled).map(({ email: _email, isTemporary: _isTemp, disabled: _disabled, ...rest }) => rest));
    return;
  }

  res.json(req.query.includeDisabled === 'true' ? users : users.filter(u => !u.disabled));
});

// Public member profiles with host count and read book count
userRoutes.get('/profiles', (_req: Request, res: Response) => {
  const users = db.select({
    id: schema.users.id,
    username: schema.users.username,
    isAdmin: schema.users.isAdmin,
  }).from(schema.users)
    .where(and(eq(schema.users.isTemporary, false), sql`${schema.users.disabledAt} IS NULL`))
    .all();

  // Batch: host counts in one query
  const hostCounts = db.select({
    hostId: schema.meets.hostId,
    count: sql<number>`count(*)`.as('count'),
  }).from(schema.meets)
    .where(sql`${schema.meets.phase} != 'cancelled'`)
    .groupBy(schema.meets.hostId)
    .all();
  const hostMap = new Map(hostCounts.map(r => [r.hostId, r.count]));

  // Batch: read book counts in one query
  const readCounts = db.select({
    userId: schema.userBooks.userId,
    count: sql<number>`count(*)`.as('count'),
  }).from(schema.userBooks)
    .groupBy(schema.userBooks.userId)
    .all();
  const readMap = new Map(readCounts.map(r => [r.userId, r.count]));

  const profiles = users.map(u => ({
    ...u,
    hostCount: hostMap.get(u.id) || 0,
    readBookCount: readMap.get(u.id) || 0,
  }));

  profiles.sort((a, b) => b.hostCount - a.hostCount);
  res.json(profiles);
});

// Profile pictures of everyone who has one
userRoutes.get('/avatars', (_req: Request, res: Response) => {
  const avatars = db.select({ userId: schema.userAvatars.userId, id: schema.userAvatars.id }).from(schema.userAvatars).all();
  res.json(Object.fromEntries(avatars.map(a => [a.userId, a.id])) satisfies AvatarsResponse);
});

/** The type of a picture by its first bytes, whatever the request says it is. */
function sniffImage(data: Buffer): string | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// The browser has already cut the picture to a small square, so the limit is low
userRoutes.put('/me/avatar', express.raw({ type: 'image/*', limit: AVATAR_MAX_BYTES }), (req: Request, res: Response, next: NextFunction) => {
  try {
    const data: unknown = req.body;
    const mime = Buffer.isBuffer(data) ? sniffImage(data) : null;
    if (!Buffer.isBuffer(data) || !mime) throw new AppError(400, 'Choose a JPEG, PNG or WebP picture');

    const avatar = { id: randomBytes(16).toString('hex'), mime, data, createdAt: new Date().toISOString() };
    db.insert(schema.userAvatars).values({ userId: req.user!.id, ...avatar })
      .onConflictDoUpdate({ target: schema.userAvatars.userId, set: avatar }).run();
    res.json({ id: avatar.id });
  } catch (err) {
    next(err);
  }
});

userRoutes.delete('/me/avatar', (req: Request, res: Response) => {
  db.delete(schema.userAvatars).where(eq(schema.userAvatars.userId, req.user!.id)).run();
  res.json({ ok: true });
});

// Mark book as read
userRoutes.post('/me/books/:bookId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookId = req.params.bookId as string;

    const book = db.select({ id: schema.books.id }).from(schema.books).where(eq(schema.books.id, bookId)).get();
    if (!book) throw new AppError(404, 'Book not found');

    const existing = db.select().from(schema.userBooks)
      .where(and(eq(schema.userBooks.userId, req.user!.id), eq(schema.userBooks.bookId, bookId)))
      .get();

    if (!existing) {
      db.insert(schema.userBooks).values({
        userId: req.user!.id,
        bookId,
        createdAt: new Date().toISOString(),
      }).run();
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Unmark book as read
userRoutes.delete('/me/books/:bookId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookId = req.params.bookId as string;

    db.delete(schema.userBooks)
      .where(and(eq(schema.userBooks.userId, req.user!.id), eq(schema.userBooks.bookId, bookId)))
      .run();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Single member profile
userRoutes.get('/:id/profile', (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;
    const u = db.select({
      id: schema.users.id,
      username: schema.users.username,
      isAdmin: schema.users.isAdmin,
      createdAt: schema.users.createdAt,
    }).from(schema.users)
      .where(eq(schema.users.id, id))
      .get();

    if (!u) throw new AppError(404, 'User not found');

    const hostCount = db.select({ count: sql<number>`count(*)` })
      .from(schema.meets)
      .where(and(
        eq(schema.meets.hostId, id),
        sql`${schema.meets.phase} != 'cancelled'`,
      ))
      .get()!.count;

    const readBooks = db.select({
      id: schema.books.id,
      title: schema.books.title,
      author: schema.books.author,
    }).from(schema.userBooks)
      .leftJoin(schema.books, eq(schema.userBooks.bookId, schema.books.id))
      .where(eq(schema.userBooks.userId, id))
      .all();

    res.json({ ...u, hostCount, readBooks });
  } catch (err) {
    next(err);
  }
});

// Toggle admin status
userRoutes.patch('/:id/admin', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;

    if (id === req.user!.id) {
      throw new AppError(400, 'Cannot change your own admin status');
    }

    const user = db.select().from(schema.users).where(eq(schema.users.id, id)).get();
    if (!user) throw new AppError(404, 'User not found');
    if (user.disabledAt) throw new AppError(400, 'This member has been removed');

    // A2: Increment tokenVersion to invalidate existing refresh tokens
    db.update(schema.users)
      .set({ isAdmin: !user.isAdmin, tokenVersion: user.tokenVersion + 1, updatedAt: new Date().toISOString() })
      .where(eq(schema.users.id, id))
      .run();
    revokeUserSessions(id);

    res.json({ id, isAdmin: !user.isAdmin });
  } catch (err) {
    next(err);
  }
});

// A link with which a member can choose a new password, for an admin to pass on.
// The way back in for a member when the app sends no email or theirs no longer works.
userRoutes.post('/:id/reset-link', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = db.select().from(schema.users).where(eq(schema.users.id, req.params.id as string)).get();
    if (!user || user.disabledAt) throw new AppError(404, 'User not found');

    const { token, expiresAt } = createPasswordReset(user.id);
    res.status(201).json({ resetUrl: getPasswordResetUrl(token), expiresAt });
  } catch (err) {
    next(err);
  }
});

// Remove user: erased if nothing refers to them, otherwise deactivated so their history keeps a name
userRoutes.delete('/:id', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;

    if (id === req.user!.id) {
      throw new AppError(400, 'Cannot remove yourself');
    }

    const user = db.select().from(schema.users).where(eq(schema.users.id, id)).get();
    if (!user) throw new AppError(404, 'User not found');
    if (user.disabledAt) throw new AppError(400, 'This member has already been removed');

    // A10: An active meet needs a host; finished ones just keep the name
    const activeMeet = db.select({ id: schema.meets.id })
      .from(schema.meets)
      .where(and(eq(schema.meets.hostId, id), inArray(schema.meets.phase, ['draft', 'voting', 'reading'])))
      .get();
    if (activeMeet) {
      throw new AppError(400, 'Cannot remove a user who is hosting active meets. Reassign or cancel their active meets first.');
    }

    const removeUser = sqlite.transaction((): boolean => {
      try {
        db.delete(schema.users).where(eq(schema.users.id, id)).run();
        return false;
      } catch (err) {
        // The foreign keys tell us whether the user has history, whichever table it is in
        if ((err as { code?: string }).code !== 'SQLITE_CONSTRAINT_FOREIGNKEY') throw err;
      }

      const now = new Date().toISOString();
      db.update(schema.users)
        .set({
          username: removedUsername(user.username),
          disabledAt: now,
          email: '', // frees the address for a new invitation
          isAdmin: false,
          tokenVersion: user.tokenVersion + 1,
          updatedAt: now,
        })
        .where(eq(schema.users.id, id))
        .run();
      db.delete(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.userId, id)).run();
      db.delete(schema.userAvatars).where(eq(schema.userAvatars.userId, id)).run();
      revokeUserSessions(id);
      return true;
    });

    const disabled = removeUser();
    res.json({ ok: true, disabled });
  } catch (err) {
    next(err);
  }
});
