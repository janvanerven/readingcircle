import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { requireAdmin } from '../../middleware/auth';
import { db, schema, sqlite } from '../../db';
import { eq, and, sql } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { isNonEmptyString } from '../../utils/validation';

/** Past meets from a CSV file. */
export const importRoutes = Router();

importRoutes.post('/import', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { meets: rows } = (req.body ?? {}) as { meets: { sequence: number; host: string; book: string }[] };
    if (!rows || !Array.isArray(rows)) throw new AppError(400, 'meets array is required');
    if (rows.length > 500) {
      throw new AppError(400, 'Maximum 500 rows per import');
    }

    const imported: string[] = [];
    const errors: { row: number; error: string }[] = [];

    // B3: Wrap import in transaction
    const importMeets = sqlite.transaction(() => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] ?? ({} as Partial<(typeof rows)[number]>);
        const rowNum = i + 1;

        const seq = Number(row.sequence);
        if (!Number.isInteger(seq) || seq < 1) {
          errors.push({ row: rowNum, error: `Invalid sequence: ${row.sequence}` });
          continue;
        }

        if (!isNonEmptyString(row.host) || !isNonEmptyString(row.book)) {
          errors.push({ row: rowNum, error: 'Host and book are required' });
          continue;
        }

        // Historical CSVs may name someone who has since been removed (and renamed)
        const findHost = (name: string) => db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(sql`lower(${schema.users.username}) = lower(${name})`)
          .get();
        const hostUser = findHost(row.host) ?? findHost(`${row.host} (removed)`);
        if (!hostUser) {
          errors.push({ row: rowNum, error: `Host not found: ${row.host}` });
          continue;
        }

        const book = db
          .select({ id: schema.books.id })
          .from(schema.books)
          .where(sql`lower(${schema.books.title}) = lower(${row.book})`)
          .get();
        if (!book) {
          errors.push({ row: rowNum, error: `Book not found: ${row.book}` });
          continue;
        }

        const createdAt = new Date(Date.UTC(2000, 0, 1) + (seq - 1) * 60000).toISOString();
        const existing = db
          .select({ id: schema.meets.id })
          .from(schema.meets)
          .where(and(
            eq(schema.meets.phase, 'completed'),
            eq(schema.meets.createdAt, createdAt),
            eq(schema.meets.hostId, hostUser.id),
            eq(schema.meets.selectedBookId, book.id),
          ))
          .get();
        if (existing) {
          errors.push({ row: rowNum, error: 'already imported' });
          continue;
        }

        const meetId = randomUUID();

        db.insert(schema.meets).values({
          id: meetId,
          hostId: hostUser.id,
          phase: 'completed',
          selectedBookId: book.id,
          createdAt,
          updatedAt: createdAt,
        }).run();

        db.insert(schema.meetCandidates).values({
          id: randomUUID(),
          meetId,
          bookId: book.id,
          addedBy: req.user!.id,
        }).run();

        imported.push(meetId);
      }
    });

    importMeets();
    res.json({ imported: imported.length, errors });
  } catch (err) {
    next(err);
  }
});
