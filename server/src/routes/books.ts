import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { authenticate, requireAdmin, requireSetupComplete } from '../middleware/auth';
import { db, schema, sqlite } from '../db';
import { rateLimit } from 'express-rate-limit';
import { eq, ne, and, sql } from 'drizzle-orm';
import { AppError } from '../middleware/error';
import { isNonEmptyString, isValidStringField } from '../utils/validation';
import { assertStringFields, bookKey, getExistingBookKeys, validateBookFields } from '../lib/books';
import { fetchCoverUrl, lookupBook, OpenLibraryError } from '../lib/openlibrary';

export const bookRoutes = Router();

bookRoutes.use(authenticate);
bookRoutes.use(requireSetupComplete);

const bookSelectFields = {
  id: schema.books.id,
  title: schema.books.title,
  author: schema.books.author,
  year: schema.books.year,
  country: schema.books.country,
  originalLanguage: schema.books.originalLanguage,
  type: schema.books.type,
  introduction: schema.books.introduction,
  coverUrl: schema.books.coverUrl,
  addedBy: schema.books.addedBy,
  addedByUsername: schema.users.username,
  createdAt: schema.books.createdAt,
  updatedAt: schema.books.updatedAt,
};

// Books that are selected in completed meets = "read"
function getReadBookIds(): Set<string | null> {
  return new Set(
    db.select({ selectedBookId: schema.meets.selectedBookId })
      .from(schema.meets)
      .where(eq(schema.meets.phase, 'completed'))
      .all()
      .map(m => m.selectedBookId)
      .filter(Boolean)
  );
}

function isDuplicateBook(title: string, author: string, exceptId?: string): boolean {
  const key = bookKey(title, author);
  return db.select({ id: schema.books.id, title: schema.books.title, author: schema.books.author })
    .from(schema.books)
    .all()
    .some(b => b.id !== exceptId && bookKey(b.title, b.author) === key);
}

// List all books
bookRoutes.get('/', (_req: Request, res: Response) => {
  const books = db
    .select(bookSelectFields)
    .from(schema.books)
    .leftJoin(schema.users, eq(schema.books.addedBy, schema.users.id))
    .all();

  const readBookIds = getReadBookIds();

  // Count how many times each book appeared as a candidate
  const candidateCounts = new Map(
    db.select({
      bookId: schema.meetCandidates.bookId,
      count: sql<number>`count(*)`.as('count'),
    })
      .from(schema.meetCandidates)
      .groupBy(schema.meetCandidates.bookId)
      .all()
      .map(r => [r.bookId, r.count])
  );

  res.json(books.map(b => ({
    ...b,
    isRead: readBookIds.has(b.id),
    candidateCount: candidateCounts.get(b.id) || 0,
  })));
});

const lookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many lookups, please try again in a minute' },
});

// Someone is waiting for the answer, so give up rather than queue behind a long backoff
const LOOKUP_MAX_WAIT_MS = 10_000;

// Look up book details on Open Library — must come before /:id
bookRoutes.get('/lookup', lookupLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, author } = req.query;
    if (typeof title !== 'string' || !isValidStringField(title, 500)) {
      throw new AppError(400, 'Title must be between 1 and 500 characters');
    }
    if (author !== undefined && (typeof author !== 'string' || author.length > 200)) {
      throw new AppError(400, 'Author must be under 200 characters');
    }

    const results = await lookupBook(title.trim(), author?.trim() || undefined, { maxWaitMs: LOOKUP_MAX_WAIT_MS });
    res.json({ results });
  } catch (err) {
    if (err instanceof OpenLibraryError) {
      console.warn('Book lookup failed:', err.message);
      next(new AppError(502, 'Open Library could not be reached. Please try again later or fill in the details yourself.'));
      return;
    }
    next(err);
  }
});

// Get book detail
bookRoutes.get('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const book = db
      .select(bookSelectFields)
      .from(schema.books)
      .leftJoin(schema.users, eq(schema.books.addedBy, schema.users.id))
      .where(eq(schema.books.id, req.params.id as string))
      .get();

    if (!book) throw new AppError(404, 'Book not found');

    // Find meets where this book was selected
    const selectedInMeets = db
      .select({
        id: schema.meets.id,
        phase: schema.meets.phase,
        selectedDate: schema.meets.selectedDate,
        hostId: schema.meets.hostId,
        hostUsername: schema.users.username,
        selectedBookTitle: schema.books.title,
      })
      .from(schema.meets)
      .leftJoin(schema.users, eq(schema.meets.hostId, schema.users.id))
      .leftJoin(schema.books, eq(schema.meets.selectedBookId, schema.books.id))
      .where(and(
        eq(schema.meets.selectedBookId, req.params.id as string),
        ne(schema.meets.phase, 'cancelled'),
      ))
      .all()
      .map(m => ({
        id: m.id,
        label: m.selectedBookTitle
          ? `${m.selectedBookTitle} at ${m.hostUsername}`
          : `Draft Meet by ${m.hostUsername}`,
        hostUsername: m.hostUsername,
        selectedBookTitle: m.selectedBookTitle,
        phase: m.phase,
        selectedDate: m.selectedDate,
      }));

    // Find meets where this book was a candidate (exclude cancelled)
    const candidateInMeets = db
      .select({
        meetId: schema.meetCandidates.meetId,
        meetPhase: schema.meets.phase,
        meetSelectedDate: schema.meets.selectedDate,
        hostUsername: schema.users.username,
        selectedBookTitle: schema.books.title,
      })
      .from(schema.meetCandidates)
      .leftJoin(schema.meets, eq(schema.meetCandidates.meetId, schema.meets.id))
      .leftJoin(schema.users, eq(schema.meets.hostId, schema.users.id))
      .leftJoin(schema.books, eq(schema.meets.selectedBookId, schema.books.id))
      .where(and(
        eq(schema.meetCandidates.bookId, req.params.id as string),
        ne(schema.meets.phase, 'cancelled'),
      ))
      .all()
      .map(m => ({
        id: m.meetId,
        label: m.selectedBookTitle
          ? `${m.selectedBookTitle} at ${m.hostUsername}`
          : `Draft Meet by ${m.hostUsername}`,
        hostUsername: m.hostUsername,
        selectedBookTitle: m.selectedBookTitle,
        phase: m.meetPhase,
        selectedDate: m.meetSelectedDate,
      }));

    // Get comments
    const comments = db
      .select({
        id: schema.bookComments.id,
        bookId: schema.bookComments.bookId,
        userId: schema.bookComments.userId,
        username: schema.users.username,
        content: schema.bookComments.content,
        createdAt: schema.bookComments.createdAt,
        updatedAt: schema.bookComments.updatedAt,
      })
      .from(schema.bookComments)
      .leftJoin(schema.users, eq(schema.bookComments.userId, schema.users.id))
      .where(eq(schema.bookComments.bookId, req.params.id as string))
      .all();

    // Check if the current user has personally read this book
    const userHasRead = !!db.select()
      .from(schema.userBooks)
      .where(and(eq(schema.userBooks.userId, req.user!.id), eq(schema.userBooks.bookId, req.params.id as string)))
      .get();

    const candidateCount = db.select({ count: sql<number>`count(*)` })
      .from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.bookId, req.params.id as string))
      .get()!.count;

    res.json({
      ...book,
      isRead: getReadBookIds().has(book.id),
      candidateCount,
      userHasRead,
      selectedInMeets,
      candidateInMeets,
      comments,
    });
  } catch (err) {
    next(err);
  }
});

// Create a book
bookRoutes.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, author, year, country, originalLanguage, type, introduction } = req.body;
    if (!title || !author) {
      throw new AppError(400, 'Title and author are required');
    }
    validateBookFields(req.body);

    const trimmedTitle: string = title.trim();
    const trimmedAuthor: string = author.trim();
    if (isDuplicateBook(trimmedTitle, trimmedAuthor)) {
      throw new AppError(409, 'This book is already on the reading list');
    }
    const now = new Date().toISOString();
    const id = randomUUID();

    db.insert(schema.books).values({
      id,
      title: trimmedTitle,
      author: trimmedAuthor,
      year: year || null,
      country: country || null,
      originalLanguage: originalLanguage || null,
      type: type || null,
      introduction: introduction || null,
      addedBy: req.user!.id,
      createdAt: now,
      updatedAt: now,
    }).run();

    // Background cover fetch (non-blocking) — B8: catch errors
    fetchCoverUrl(trimmedTitle, trimmedAuthor).then(coverUrl => {
      if (coverUrl) {
        db.update(schema.books)
          .set({ coverUrl })
          .where(eq(schema.books.id, id))
          .run();
      }
    }).catch(err => console.error('Background cover fetch failed:', err));

    const book = db
      .select(bookSelectFields)
      .from(schema.books)
      .leftJoin(schema.users, eq(schema.books.addedBy, schema.users.id))
      .where(eq(schema.books.id, id))
      .get();

    res.status(201).json({ ...book, isRead: false, candidateCount: 0 });
  } catch (err) {
    next(err);
  }
});

// Update a book (creator or admin only)
bookRoutes.put('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const book = db.select().from(schema.books).where(eq(schema.books.id, req.params.id as string)).get();
    if (!book) throw new AppError(404, 'Book not found');

    if (book.addedBy !== req.user!.id && !req.user!.isAdmin) {
      throw new AppError(403, 'Only the person who added this book or an admin can edit it');
    }

    const { year, country, originalLanguage, type, introduction } = req.body;
    validateBookFields(req.body);
    // Validated above: title and author are either left out or non-blank text
    const title: string | undefined = req.body.title?.trim();
    const author: string | undefined = req.body.author?.trim();
    // Only a change of title or author can create a duplicate; other edits always go through
    const newTitle = title ?? book.title;
    const newAuthor = author ?? book.author;
    if (bookKey(newTitle, newAuthor) !== bookKey(book.title, book.author)
      && isDuplicateBook(newTitle, newAuthor, book.id)) {
      throw new AppError(409, 'This book is already on the reading list');
    }
    const now = new Date().toISOString();

    db.update(schema.books)
      .set({
        ...(title !== undefined && { title }),
        ...(author !== undefined && { author }),
        ...(year !== undefined && { year: year || null }),
        ...(country !== undefined && { country: country || null }),
        ...(originalLanguage !== undefined && { originalLanguage: originalLanguage || null }),
        ...(type !== undefined && { type: type || null }),
        ...(introduction !== undefined && { introduction: introduction || null }),
        updatedAt: now,
      })
      .where(eq(schema.books.id, req.params.id as string))
      .run();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Delete a book (creator or admin only, unless used in a Meet)
bookRoutes.delete('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const book = db.select().from(schema.books).where(eq(schema.books.id, req.params.id as string)).get();
    if (!book) throw new AppError(404, 'Book not found');

    if (book.addedBy !== req.user!.id && !req.user!.isAdmin) {
      throw new AppError(403, 'Only the person who added this book or an admin can delete it');
    }

    // Check if book is selected in any meet
    const selectedIn = db.select({ id: schema.meets.id })
      .from(schema.meets)
      .where(eq(schema.meets.selectedBookId, req.params.id as string))
      .get();

    if (selectedIn) {
      throw new AppError(400, 'Cannot delete this book because it is selected in a Meet');
    }

    // Check if book is a candidate in any meet
    const candidateIn = db.select({ id: schema.meetCandidates.id })
      .from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.bookId, req.params.id as string))
      .get();

    if (candidateIn) {
      throw new AppError(400, 'Cannot delete this book because it is a candidate in a Meet');
    }

    // A Top 5 can outlive the meet that made the book eligible
    const rankedIn = db.select({ id: schema.meetTop5.id })
      .from(schema.meetTop5)
      .where(eq(schema.meetTop5.bookId, req.params.id as string))
      .get();

    if (rankedIn) {
      throw new AppError(400, 'Cannot delete this book because it is in a member\'s Top 5');
    }

    // Delete comments first, then the book
    db.delete(schema.bookComments).where(eq(schema.bookComments.bookId, req.params.id as string)).run();
    db.delete(schema.books).where(eq(schema.books.id, req.params.id as string)).run();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

let backfillInProgress = false;

// Backfill covers for all books missing them (admin only)
bookRoutes.post('/backfill-covers', requireAdmin, async (_req: Request, res: Response, next: NextFunction) => {
  if (backfillInProgress) {
    next(new AppError(409, 'A cover backfill is already running'));
    return;
  }
  backfillInProgress = true;
  try {
    const booksWithoutCovers = db.select({ id: schema.books.id, title: schema.books.title, author: schema.books.author })
      .from(schema.books)
      .where(sql`${schema.books.coverUrl} IS NULL`)
      .all();

    let updated = 0;
    // fetchCoverUrl is throttled to stay polite to Open Library
    for (const book of booksWithoutCovers) {
      const coverUrl = await fetchCoverUrl(book.title, book.author);
      if (coverUrl) {
        db.update(schema.books).set({ coverUrl }).where(eq(schema.books.id, book.id)).run();
        updated++;
      }
    }

    res.json({ total: booksWithoutCovers.length, updated });
  } catch (err) {
    next(err);
  } finally {
    backfillInProgress = false;
  }
});

// Fetch/refresh cover for a book — A8: requireAdmin
bookRoutes.post('/:id/fetch-cover', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const book = db.select().from(schema.books).where(eq(schema.books.id, req.params.id as string)).get();
    if (!book) throw new AppError(404, 'Book not found');

    const coverUrl = await fetchCoverUrl(book.title, book.author);
    if (coverUrl) {
      db.update(schema.books)
        .set({ coverUrl })
        .where(eq(schema.books.id, req.params.id as string))
        .run();
    }

    res.json({ coverUrl });
  } catch (err) {
    next(err);
  }
});

// Add comment
/** The text of a comment from a request body, trimmed. */
function commentText(value: unknown): string {
  if (!isNonEmptyString(value) || !value.trim()) throw new AppError(400, 'Comment content is required');
  if (value.length > 2000) throw new AppError(400, 'Comment must be under 2000 characters');
  return value.trim();
}

function getComment(bookId: string, commentId: string) {
  const comment = db.select().from(schema.bookComments)
    .where(and(eq(schema.bookComments.id, commentId), eq(schema.bookComments.bookId, bookId))).get();
  if (!comment) throw new AppError(404, 'Comment not found');
  return comment;
}

// Change a comment: only its author
bookRoutes.put('/:id/comments/:commentId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const comment = getComment(req.params.id as string, req.params.commentId as string);
    if (comment.userId !== req.user!.id) throw new AppError(403, 'You can only edit your own comments');

    const content = commentText(req.body.content);
    const updatedAt = new Date().toISOString();
    db.update(schema.bookComments).set({ content, updatedAt }).where(eq(schema.bookComments.id, comment.id)).run();

    res.json({ ...comment, username: req.user!.username, content, updatedAt });
  } catch (err) {
    next(err);
  }
});

// Delete a comment: its author, or an admin
bookRoutes.delete('/:id/comments/:commentId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const comment = getComment(req.params.id as string, req.params.commentId as string);
    if (comment.userId !== req.user!.id && !req.user!.isAdmin) {
      throw new AppError(403, 'You can only delete your own comments');
    }
    db.delete(schema.bookComments).where(eq(schema.bookComments.id, comment.id)).run();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

bookRoutes.post('/:id/comments', (req: Request, res: Response, next: NextFunction) => {
  try {
    const book = db.select().from(schema.books).where(eq(schema.books.id, req.params.id as string)).get();
    if (!book) throw new AppError(404, 'Book not found');

    const content = commentText(req.body.content);

    const id = randomUUID();
    const now = new Date().toISOString();

    db.insert(schema.bookComments).values({
      id,
      bookId: req.params.id as string,
      userId: req.user!.id,
      content,
      createdAt: now,
    }).run();

    res.status(201).json({
      id,
      bookId: req.params.id as string,
      userId: req.user!.id,
      username: req.user!.username,
      content,
      createdAt: now,
      updatedAt: null,
    });
  } catch (err) {
    next(err);
  }
});

// Bulk import books (admin only)
bookRoutes.post('/import', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { books: rows } = req.body as { books: Record<string, string>[] };
    if (!rows || !Array.isArray(rows)) {
      throw new AppError(400, 'books array is required');
    }
    if (rows.length > 500) {
      throw new AppError(400, 'Maximum 500 rows per import');
    }

    const now = new Date().toISOString();
    let imported = 0;
    let skipped = 0;
    const errors: { row: number; error: string }[] = [];

    // B3: Wrap book import in transaction
    const importBooks = sqlite.transaction(() => {
      const seen = getExistingBookKeys();

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          assertStringFields(row);
          if (!row.title?.trim() || !row.author?.trim()) {
            errors.push({ row: i + 1, error: 'Title and author are required' });
            continue;
          }
          validateBookFields(row);

          const key = bookKey(row.title, row.author);
          if (seen.has(key)) {
            skipped++;
            continue;
          }

          db.insert(schema.books).values({
            id: randomUUID(),
            title: row.title.trim(),
            author: row.author.trim(),
            year: row.year?.trim() || null,
            country: row.country?.trim() || null,
            originalLanguage: row.originalLanguage?.trim() || null,
            type: row.type?.trim() || null,
            introduction: row.introduction?.trim() || null,
            addedBy: req.user!.id,
            createdAt: now,
            updatedAt: now,
          }).run();
          seen.add(key);
          imported++;
        } catch (err) {
          errors.push({ row: i + 1, error: err instanceof AppError ? err.message : 'Unknown error' });
        }
      }
    });

    importBooks();
    res.json({ imported, skipped, errors });
  } catch (err) {
    next(err);
  }
});
