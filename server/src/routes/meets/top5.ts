import type { ImportTop5Response } from '@readingcircle/shared';
import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, ne, and, inArray, sql } from 'drizzle-orm';
import { addFormerMember, checkFormerMemberName, findMemberByName } from '../../lib/formerMembers';
import { requireAdmin } from '../../middleware/auth';
import { AppError } from '../../middleware/error';
import { idField, listOf, parseBody, z } from '../../utils/body';
import { getMeetLabel } from './shared';

const RANK_MESSAGE = 'Rank must be an integer between 1 and 5';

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

/** The books the circle has read or is reading: only those can be ranked. */
function readBookIds(): Set<string> {
  return new Set(db.select({ bookId: schema.meets.selectedBookId }).from(schema.meets)
    .where(inArray(schema.meets.phase, ['completed', 'reading'])).all()
    .map(m => m.bookId).filter((id): id is string => !!id));
}

type Entry = { bookId: string; rank: number };

function checkEntries(entries: Entry[], validBookIds: Set<string>): void {
  if (new Set(entries.map(e => e.rank)).size !== entries.length) {
    throw new AppError(400, 'Duplicate ranks are not allowed');
  }
  if (new Set(entries.map(e => e.bookId)).size !== entries.length) {
    throw new AppError(400, 'Duplicate books are not allowed');
  }
  if (entries.some(e => !validBookIds.has(e.bookId))) {
    throw new AppError(400, 'Only books that have been selected in completed or current meets can be in your Top 5');
  }
}

/** Puts a member's list in place of the one they had for this meet. */
function saveTop5(meetId: string, userId: string, entries: Entry[]): void {
  db.delete(schema.meetTop5).where(and(eq(schema.meetTop5.meetId, meetId), eq(schema.meetTop5.userId, userId))).run();
  for (const { bookId, rank } of entries) {
    db.insert(schema.meetTop5).values({ id: randomUUID(), meetId, userId, bookId, rank }).run();
  }
}

const entriesField = listOf({
  bookId: idField('Each entry requires a bookId'),
  rank: z.number({ error: RANK_MESSAGE }).int(RANK_MESSAGE).min(1, RANK_MESSAGE).max(5, RANK_MESSAGE),
}, 'entries array is required', 'Each entry requires a bookId');

// === Top 5 lists from before the app ===

const MAX_IMPORT = 1000;

const importRowSchema = z.object({
  meetId: idField('Meet not found'),
  userId: z.string().max(100).nullish(),
  member: z.string().trim().max(100, 'Name is too long').nullish(),
  formerMember: z.boolean().nullish(),
  entries: entriesField,
}, { error: 'Invalid row' });

top5Routes.post('/top5/import', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { lists, replace } = (req.body ?? {}) as { lists: unknown; replace?: unknown };
    if (!Array.isArray(lists)) throw new AppError(400, 'lists array is required');
    if (lists.length > MAX_IMPORT) throw new AppError(400, `Maximum ${MAX_IMPORT} lists per import`);

    const validBookIds = readBookIds();
    const result: ImportTop5Response = { imported: 0, membersAdded: 0, errors: [] };
    const inThisImport = new Set<string>();

    /** Checks everything about a row before writing anything, so a refused row leaves nothing behind. */
    const importRow = (raw: unknown) => {
      const parsed = importRowSchema.safeParse(raw);
      if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid row');
      const row = parsed.data;
      if (row.entries.length === 0) throw new AppError(400, 'The list is empty');
      checkEntries(row.entries, validBookIds);

      const meet = db.select({ phase: schema.meets.phase }).from(schema.meets).where(eq(schema.meets.id, row.meetId)).get();
      if (!meet) throw new AppError(404, 'Meet not found');
      if (meet.phase !== 'completed' && meet.phase !== 'reading') {
        throw new AppError(400, 'Top 5 can only be submitted during reading or completed phase');
      }

      let userId: string | undefined;
      if (row.userId) {
        userId = db.select({ id: schema.users.id }).from(schema.users)
          .where(and(eq(schema.users.id, row.userId), eq(schema.users.isTemporary, false))).get()?.id;
        if (!userId) throw new AppError(404, 'Member not found');
      } else {
        if (!row.member) throw new AppError(400, 'Member is required');
        userId = findMemberByName(row.member);
        if (!userId) {
          if (!row.formerMember) throw new AppError(400, `Member not found: ${row.member}`);
          checkFormerMemberName(row.member);
          userId = addFormerMember(row.member);
          result.membersAdded++;
        }
      }

      const key = `${row.meetId} ${userId}`;
      if (inThisImport.has(key)) throw new AppError(409, 'This member has two lists for the same meet');
      const existing = db.select({ id: schema.meetTop5.id }).from(schema.meetTop5)
        .where(and(eq(schema.meetTop5.meetId, row.meetId), eq(schema.meetTop5.userId, userId))).get();
      if (existing && replace !== true) throw new AppError(409, 'already there');

      saveTop5(row.meetId, userId, row.entries);
      inThisImport.add(key);
      result.imported++;
    };

    sqlite.transaction(() => {
      lists.forEach((row, index) => {
        try {
          importRow(row);
        } catch (err) {
          if (!(err instanceof AppError)) throw err;
          result.errors.push({ row: index + 1, error: err.message });
        }
      });
    })();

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

    const { entries } = parseBody(req, { entries: entriesField });

    const validBookIds = readBookIds();
    checkEntries(entries, validBookIds);
    if (entries.length > Math.min(5, validBookIds.size)) {
      throw new AppError(400, `You can only select up to ${Math.min(5, validBookIds.size)} books`);
    }

    // B3: Wrap top5 submission in transaction
    sqlite.transaction(() => saveTop5(meet.id, req.user!.id, entries))();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
