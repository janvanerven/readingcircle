import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, ne, and, sql } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { getMeetLabel } from './shared';

/** Members' Top 5 lists and the group ranking built from them. */
export const top5Routes = Router();

// Get latest Top 5 per member (from the most recent meet that has top5 entries)
top5Routes.get('/top5/latest', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const latestMeetWithTop5 = db
      .select({
        meetId: schema.meetTop5.meetId,
        meetCreatedAt: schema.meets.createdAt,
        hostUsername: schema.users.username,
        selectedBookTitle: schema.books.title,
      })
      .from(schema.meetTop5)
      .leftJoin(schema.meets, eq(schema.meetTop5.meetId, schema.meets.id))
      .leftJoin(schema.users, eq(schema.meets.hostId, schema.users.id))
      .leftJoin(schema.books, eq(schema.meets.selectedBookId, schema.books.id))
      // Lists handed in for a meet that was cancelled afterwards don't count
      .where(ne(schema.meets.phase, 'cancelled'))
      .orderBy(sql`${schema.meets.createdAt} DESC`)
      .limit(1)
      .get();

    if (!latestMeetWithTop5) {
      res.json(null);
      return;
    }

    const meetLabel = getMeetLabel(latestMeetWithTop5.hostUsername!, latestMeetWithTop5.selectedBookTitle);

    const entries = db
      .select({
        userId: schema.meetTop5.userId,
        username: schema.users.username,
        bookId: schema.meetTop5.bookId,
        bookTitle: schema.books.title,
        bookAuthor: schema.books.author,
        rank: schema.meetTop5.rank,
      })
      .from(schema.meetTop5)
      .leftJoin(schema.users, eq(schema.meetTop5.userId, schema.users.id))
      .leftJoin(schema.books, eq(schema.meetTop5.bookId, schema.books.id))
      .where(eq(schema.meetTop5.meetId, latestMeetWithTop5.meetId))
      .all();

    const userMap = new Map<string, { username: string; entries: { bookId: string; bookTitle: string; bookAuthor: string; rank: number }[] }>();
    for (const e of entries) {
      const existing = userMap.get(e.userId);
      const entry = { bookId: e.bookId, bookTitle: e.bookTitle!, bookAuthor: e.bookAuthor!, rank: e.rank };
      if (existing) {
        existing.entries.push(entry);
      } else {
        userMap.set(e.userId, { username: e.username!, entries: [entry] });
      }
    }

    const userTop5s = Array.from(userMap.entries()).map(([userId, data]) => ({
      userId,
      username: data.username,
      entries: data.entries.sort((a, b) => a.rank - b.rank),
    }));

    res.json({
      meetId: latestMeetWithTop5.meetId,
      meetLabel,
      hostUsername: latestMeetWithTop5.hostUsername,
      selectedBookTitle: latestMeetWithTop5.selectedBookTitle,
      userTop5s,
    });
  } catch (err) {
    next(err);
  }
});

// Group ranking: every member counts once, with the list they handed in last
top5Routes.get('/top5/aggregate', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const entries = db
      .select({
        userId: schema.meetTop5.userId,
        meetId: schema.meetTop5.meetId,
        meetCreatedAt: schema.meets.createdAt,
        bookId: schema.meetTop5.bookId,
        bookTitle: schema.books.title,
        bookAuthor: schema.books.author,
        bookCoverUrl: schema.books.coverUrl,
        rank: schema.meetTop5.rank,
      })
      .from(schema.meetTop5)
      .innerJoin(schema.meets, eq(schema.meetTop5.meetId, schema.meets.id))
      .innerJoin(schema.books, eq(schema.meetTop5.bookId, schema.books.id))
      // Lists handed in for a meet that was cancelled afterwards don't count
      .where(ne(schema.meets.phase, 'cancelled'))
      .all();

    // A member's list for an earlier meet is replaced by their list for a later one
    const latestList = new Map<string, { meetId: string; meetCreatedAt: string }>();
    for (const { userId, meetId, meetCreatedAt } of entries) {
      const latest = latestList.get(userId);
      if (!latest || meetCreatedAt > latest.meetCreatedAt) latestList.set(userId, { meetId, meetCreatedAt });
    }

    const aggregation = new Map<string, { bookTitle: string; bookAuthor: string; bookCoverUrl: string | null; totalPoints: number; appearances: number }>();
    for (const entry of entries) {
      if (latestList.get(entry.userId)!.meetId !== entry.meetId) continue;
      const points = 6 - entry.rank;
      const existing = aggregation.get(entry.bookId);
      if (existing) {
        existing.totalPoints += points;
        existing.appearances += 1;
      } else {
        aggregation.set(entry.bookId, {
          bookTitle: entry.bookTitle,
          bookAuthor: entry.bookAuthor,
          bookCoverUrl: entry.bookCoverUrl,
          totalPoints: points,
          appearances: 1,
        });
      }
    }

    const result = Array.from(aggregation.entries())
      .map(([bookId, data]) => ({ bookId, ...data }))
      .sort((a, b) => b.totalPoints - a.totalPoints);

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// === Top 5 ===

// Submit top 5
top5Routes.post('/:id/top5', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'reading' && meet.phase !== 'completed') {
      throw new AppError(400, 'Top 5 can only be submitted during reading or completed phase');
    }

    const { entries } = req.body as { entries: { bookId: string; rank: number }[] };
    if (!entries || !Array.isArray(entries)) throw new AppError(400, 'entries array is required');

    for (const entry of entries) {
      if (!entry || typeof entry.bookId !== 'string' || !entry.bookId) {
        throw new AppError(400, 'Each entry requires a bookId');
      }
      if (!Number.isInteger(entry.rank) || entry.rank < 1 || entry.rank > 5) {
        throw new AppError(400, 'Rank must be an integer between 1 and 5');
      }
    }

    // Validate no duplicate ranks
    const ranks = entries.map(e => e.rank);
    if (new Set(ranks).size !== ranks.length) {
      throw new AppError(400, 'Duplicate ranks are not allowed');
    }
    // Validate no duplicate bookIds
    const bookIds = entries.map(e => e.bookId);
    if (new Set(bookIds).size !== bookIds.length) {
      throw new AppError(400, 'Duplicate books are not allowed');
    }

    // Validate: only books that were selectedBook in completed meets
    const completedMeets = db.select({ selectedBookId: schema.meets.selectedBookId })
      .from(schema.meets)
      .where(eq(schema.meets.phase, 'completed'))
      .all();
    const validBookIds = new Set(completedMeets.map(m => m.selectedBookId).filter(Boolean));

    // Also allow books from meets in reading phase (including current)
    const readingMeets = db.select({ selectedBookId: schema.meets.selectedBookId })
      .from(schema.meets)
      .where(eq(schema.meets.phase, 'reading'))
      .all();
    readingMeets.forEach(m => { if (m.selectedBookId) validBookIds.add(m.selectedBookId); });

    for (const entry of entries) {
      if (!validBookIds.has(entry.bookId)) {
        throw new AppError(400, 'Only books that have been selected in completed or current meets can be in your Top 5');
      }
    }

    if (entries.length > Math.min(5, validBookIds.size)) {
      throw new AppError(400, `You can only select up to ${Math.min(5, validBookIds.size)} books`);
    }

    // B3: Wrap top5 submission in transaction
    const submitTop5 = sqlite.transaction(() => {
      db.delete(schema.meetTop5)
        .where(and(
          eq(schema.meetTop5.meetId, req.params.id as string),
          eq(schema.meetTop5.userId, req.user!.id),
        ))
        .run();

      for (const entry of entries) {
        db.insert(schema.meetTop5).values({
          id: randomUUID(),
          meetId: req.params.id as string,
          userId: req.user!.id,
          bookId: entry.bookId,
          rank: entry.rank,
        }).run();
      }
    });

    submitTop5();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
