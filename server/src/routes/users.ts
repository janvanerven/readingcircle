import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, requireAdmin, requireSetupComplete } from '../middleware/auth';
import { db, schema, sqlite } from '../db';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { AppError } from '../middleware/error';
import { revokeUserSessions } from '../services/sessions';
import { createPasswordReset } from '../services/auth';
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

// Current user's read books
userRoutes.get('/me/books', (req: Request, res: Response) => {
  const books = db.select({
    id: schema.books.id,
    title: schema.books.title,
    author: schema.books.author,
  }).from(schema.userBooks)
    .leftJoin(schema.books, eq(schema.userBooks.bookId, schema.books.id))
    .where(eq(schema.userBooks.userId, req.user!.id))
    .all();

  res.json(books);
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

// Usernames are unique, so a removed member gives theirs up for whoever registers next. The suffix
// can't be typed: parentheses don't pass isValidUsername.
function removedUsername(username: string): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${username} (removed)` : `${username} (removed ${n})`;
    const taken = db.select({ id: schema.users.id }).from(schema.users)
      .where(sql`lower(${schema.users.username}) = lower(${name})`).get();
    if (!taken) return name;
  }
}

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
      revokeUserSessions(id);
      return true;
    });

    const disabled = removeUser();
    res.json({ ok: true, disabled });
  } catch (err) {
    next(err);
  }
});
