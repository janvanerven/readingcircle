import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import type { ImportMeetRow, ImportMeetsResponse } from '@readingcircle/shared';
import { requireAdmin } from '../../middleware/auth';
import { db, schema, sqlite } from '../../db';
import { eq, and, sql } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { bookKey, validateBookFields } from '../../lib/books';
import { z } from '../../utils/body';
import { isValidIsoDate, isValidUsername } from '../../utils/validation';

/** Past meets, from the import on the Admin page. */
export const importRoutes = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

const optional = (max: number, message: string) => z.string({ error: message }).trim().max(max, message).nullish();

const rowSchema = z.object({
  sequence: z.union([z.string(), z.number()]).nullish(),
  hostId: optional(100, 'Invalid host'),
  host: optional(100, 'Host is too long'),
  formerHost: z.boolean().nullish(),
  bookId: optional(100, 'Invalid book'),
  book: optional(500, 'Title must be under 500 characters'),
  author: optional(200, 'Author must be under 200 characters'),
  date: optional(50, 'Invalid date'),
  location: optional(500, 'Location must be under 500 characters'),
}, { error: 'Invalid row' });

importRoutes.post('/import', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { meets: rows } = (req.body ?? {}) as { meets: ImportMeetRow[] };
    if (!rows || !Array.isArray(rows)) throw new AppError(400, 'meets array is required');
    if (rows.length > 500) {
      throw new AppError(400, 'Maximum 500 rows per import');
    }

    const result: ImportMeetsResponse = { imported: 0, booksAdded: 0, hostsAdded: 0, errors: [] };
    const now = new Date().toISOString();

    const findHost = (name: string) => db.select({ id: schema.users.id }).from(schema.users)
      .where(sql`lower(${schema.users.username}) = lower(${name})`).get()?.id;

    /** Checks everything about a row before writing anything, so a refused row leaves nothing behind. */
    const importRow = (raw: unknown, index: number) => {
      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid row');
      const row = parsed.data;

      // The sequence only orders meets that have no date
      const hasSequence = row.sequence !== undefined && row.sequence !== null && row.sequence !== '';
      const sequence = hasSequence ? Number(row.sequence) : index + 1;
      if (!Number.isInteger(sequence) || sequence < 1 || sequence > 1_000_000) throw new AppError(400, `Invalid sequence: ${row.sequence}`);

      const date = row.date || null;
      if (date && !isValidIsoDate(date)) throw new AppError(400, `Invalid date: ${date}`);
      if (date && Date.parse(date) > Date.now() + DAY_MS) throw new AppError(400, 'The date is in the future');

      if (!(row.hostId || row.host) || !(row.bookId || row.book)) throw new AppError(400, 'Host and book are required');

      let hostId: string | undefined;
      let newHost = false;
      if (row.hostId) {
        hostId = db.select({ id: schema.users.id }).from(schema.users)
          .where(and(eq(schema.users.id, row.hostId), eq(schema.users.isTemporary, false))).get()?.id;
        if (!hostId) throw new AppError(400, 'Host not found');
      } else {
        // The list may name someone who has since been removed (and renamed)
        hostId = findHost(row.host!) ?? findHost(`${row.host} (removed)`);
        if (!hostId) {
          if (!row.formerHost) throw new AppError(400, `Host not found: ${row.host}`);
          if (!isValidUsername(row.host!)) throw new AppError(400, `"${row.host}" cannot be used as a name`);
          newHost = true;
        }
      }

      let bookId: string | undefined;
      let newBook = false;
      if (row.bookId) {
        bookId = db.select({ id: schema.books.id }).from(schema.books).where(eq(schema.books.id, row.bookId)).get()?.id;
        if (!bookId) throw new AppError(400, 'Book not found');
      } else {
        const sameTitle = db.select({ id: schema.books.id, title: schema.books.title, author: schema.books.author })
          .from(schema.books).where(sql`lower(${schema.books.title}) = lower(${row.book})`).all();
        bookId = row.author
          ? sameTitle.find(b => bookKey(b.title, b.author) === bookKey(row.book!, row.author!))?.id
          : sameTitle[0]?.id;
        if (!bookId) {
          if (!row.author) throw new AppError(400, `Book not found: ${row.book}. Add the author to put it on the reading list.`);
          validateBookFields({ title: row.book!, author: row.author });
          newBook = true;
        }
      }

      const createdAt = date ? new Date(date).toISOString() : new Date(Date.UTC(2000, 0, 1) + (sequence - 1) * 60000).toISOString();

      // The same host and book is the same meet, unless a date or a number says otherwise
      if (hostId && bookId) {
        const same = db.select({ selectedDate: schema.meets.selectedDate, createdAt: schema.meets.createdAt }).from(schema.meets)
          .where(and(
            eq(schema.meets.phase, 'completed'),
            eq(schema.meets.hostId, hostId),
            eq(schema.meets.selectedBookId, bookId),
          )).all()
          .some(m => {
            if (date && m.selectedDate) return Math.abs(Date.parse(date) - Date.parse(m.selectedDate)) < DAY_MS;
            return hasSequence && !date ? m.createdAt === createdAt : true;
          });
        if (same) throw new AppError(409, 'already imported');
      }

      if (newHost) {
        // A former member: a name for the history, with no way to log in
        hostId = randomUUID();
        db.insert(schema.users).values({
          id: hostId, username: row.host!, email: '', passwordHash: '!',
          isAdmin: false, isTemporary: false, disabledAt: now, createdAt: now, updatedAt: now,
        }).run();
        result.hostsAdded++;
      }
      if (newBook) {
        bookId = randomUUID();
        db.insert(schema.books).values({
          id: bookId, title: row.book!, author: row.author!, addedBy: req.user!.id, createdAt: now, updatedAt: now,
        }).run();
        result.booksAdded++;
      }

      const meetId = randomUUID();
      db.insert(schema.meets).values({
        id: meetId,
        hostId: hostId!,
        phase: 'completed',
        selectedBookId: bookId!,
        selectedDate: date,
        location: row.location || null,
        createdAt,
        updatedAt: createdAt,
      }).run();
      db.insert(schema.meetCandidates).values({ id: randomUUID(), meetId, bookId: bookId!, addedBy: req.user!.id }).run();
      result.imported++;
    };

    // B3: Wrap import in transaction
    sqlite.transaction(() => {
      rows.forEach((row, index) => {
        try {
          importRow(row, index);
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
