import fs from 'fs';
import path from 'path';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { parseCsv } from '@readingcircle/shared';
import { db, schema, sqlite } from '../db';
import { bookKey, isValidCoverUrl, validateBookFields } from '../lib/books';
import { AppError } from '../middleware/error';

const SEED_APPLIED_KEY = 'books_seed_applied';

// Resolves to server/seed/books.csv from both src/services and dist/services
const DEFAULT_SEED_FILE = path.resolve(__dirname, '../../seed/books.csv');

/** Fills an empty reading list from the seed file, once. Uses no network and never prevents startup. */
export function seedBooks(): void {
  try {
    applySeed();
  } catch (err) {
    console.error('Could not seed books:', err);
  }
}

function applySeed(): void {
  if (process.env.SEED_BOOKS?.trim().toLowerCase() === 'false') return;

  const applied = db.select().from(schema.appMeta).where(eq(schema.appMeta.key, SEED_APPLIED_KEY)).get();
  if (applied || db.select({ id: schema.books.id }).from(schema.books).limit(1).get()) return;

  const file = process.env.SEED_BOOKS_FILE ? path.resolve(process.env.SEED_BOOKS_FILE) : DEFAULT_SEED_FILE;
  if (!fs.existsSync(file)) {
    if (process.env.SEED_BOOKS_FILE) console.warn(`Book seed file ${file} does not exist.`);
    return;
  }

  const admin = db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.isAdmin, true), isNull(schema.users.disabledAt)))
    .orderBy(asc(schema.users.createdAt))
    .get();
  if (!admin) {
    console.warn('No admin user exists yet, so the book seed is postponed to the next startup.');
    return;
  }

  const rows = parseCsv(fs.readFileSync(file, 'utf8'));
  const now = new Date().toISOString();
  const seen = new Set<string>();
  let imported = 0;
  let missingAuthor = 0;

  sqlite.transaction(() => {
    rows.forEach((row, i) => {
      const label = `Book seed row ${i + 1}`;
      const title = row['title'];
      const author = row['author'];
      if (!title || !author) {
        console.warn(`${label} skipped: no ${title ? `author for "${title}"` : 'title'}`);
        if (title) missingAuthor++;
        return;
      }

      const fields = {
        title,
        author,
        year: row['year'] || null,
        country: row['country'] || null,
        originalLanguage: row['originallanguage'] || null,
        type: row['type'] || null,
        introduction: row['introduction'] || null,
      };
      try {
        validateBookFields(fields as Record<string, string | undefined>);
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        console.warn(`${label} skipped: ${err.message}`);
        return;
      }

      const key = bookKey(title, author);
      if (seen.has(key)) {
        console.warn(`${label} skipped: "${title}" is listed twice`);
        return;
      }
      seen.add(key);

      const coverUrl = row['coverurl'] || null;
      if (coverUrl && !isValidCoverUrl(coverUrl)) {
        console.warn(`${label}: cover ignored, only https://covers.openlibrary.org/ is accepted`);
      }

      db.insert(schema.books).values({
        id: randomUUID(),
        ...fields,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : null,
        addedBy: admin.id,
        createdAt: now,
        updatedAt: now,
      }).run();
      imported++;
    });

    // A file without any usable row doesn't count, so it can be corrected and tried again
    if (imported > 0) {
      db.insert(schema.appMeta).values({ key: SEED_APPLIED_KEY, value: now }).run();
    }
  })();

  console.log(`Seeded ${imported} of ${rows.length} books from ${file}.`);
  if (missingAuthor > 0) {
    console.log(`${missingAuthor} seed rows have no author. Import those from the Admin page, which can look authors up.`);
  }
}
