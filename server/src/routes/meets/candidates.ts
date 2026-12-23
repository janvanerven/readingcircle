import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema } from '../../db';
import { eq, and } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { isNonEmptyString } from '../../utils/validation';
import { getTopCandidateBookIds, isHostOrAdmin, optionalText } from './shared';

/** The books a meet chooses from. */
export const candidateRoutes = Router();

// Add candidate
candidateRoutes.post('/:id/candidates', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'draft') throw new AppError(400, 'Candidates can only be added during the draft phase');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can add candidates');
    }

    const { bookId } = req.body;
    if (!isNonEmptyString(bookId)) throw new AppError(400, 'bookId is required');
    // B6: Validate motivation length
    const motivation = optionalText(req.body.motivation, 'Motivation', 2000);

    const book = db.select().from(schema.books).where(eq(schema.books.id, bookId)).get();
    if (!book) throw new AppError(404, 'Book not found');

    // B6: Candidate limit
    const existingCandidates = db.select({ id: schema.meetCandidates.id, bookId: schema.meetCandidates.bookId })
      .from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.meetId, req.params.id as string))
      .all();
    if (existingCandidates.length >= 20) {
      throw new AppError(400, 'Maximum 20 candidates per meet');
    }

    if (existingCandidates.some(c => c.bookId === bookId)) {
      throw new AppError(409, 'This book is already a candidate in this meet');
    }

    const id = randomUUID();
    db.insert(schema.meetCandidates).values({
      id,
      meetId: req.params.id as string,
      bookId,
      motivation: motivation || null,
      addedBy: req.user!.id,
    }).run();

    // Check if book was already selected in another completed meet
    const alreadySelected = db
      .select({ id: schema.meets.id })
      .from(schema.meets)
      .where(and(eq(schema.meets.selectedBookId, bookId), eq(schema.meets.phase, 'completed')))
      .all();

    res.status(201).json({
      id,
      meetId: req.params.id as string,
      bookId,
      bookTitle: book.title,
      bookAuthor: book.author,
      bookCoverUrl: book.coverUrl,
      motivation: motivation || null,
      addedBy: req.user!.id,
      addedByUsername: req.user!.username,
      alreadySelectedInMeet: alreadySelected.length > 0,
      readByUsers: db
        .select({ id: schema.userBooks.userId, username: schema.users.username })
        .from(schema.userBooks)
        .leftJoin(schema.users, eq(schema.userBooks.userId, schema.users.id))
        .where(eq(schema.userBooks.bookId, bookId))
        .all(),
    });
  } catch (err) {
    next(err);
  }
});

// Remove candidate
candidateRoutes.delete('/:id/candidates/:candidateId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'draft') throw new AppError(400, 'Candidates can only be removed during the draft phase');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can remove candidates');
    }

    // A3: Scope delete to this meet to prevent IDOR
    const candidateFilter = and(
      eq(schema.meetCandidates.id, req.params.candidateId as string),
      eq(schema.meetCandidates.meetId, req.params.id as string),
    );
    const candidate = db.select({ bookId: schema.meetCandidates.bookId })
      .from(schema.meetCandidates).where(candidateFilter).get();
    db.delete(schema.meetCandidates).where(candidateFilter).run();

    if (candidate && candidate.bookId === meet.selectedBookId) {
      db.update(schema.meets)
        .set({ selectedBookId: null, updatedAt: new Date().toISOString() })
        .where(eq(schema.meets.id, req.params.id as string))
        .run();
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Select a book (only allowed with 1 candidate in draft, or after reveal from top scorers)
candidateRoutes.post('/:id/candidates/select', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can select a book');
    }

    const { bookId } = req.body;
    if (!bookId) throw new AppError(400, 'bookId is required');
    const book = typeof bookId === 'string'
      ? db.select({ id: schema.books.id }).from(schema.books).where(eq(schema.books.id, bookId)).get()
      : undefined;
    if (!book) throw new AppError(400, 'Invalid selected book');

    const candidates = db.select().from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.meetId, req.params.id as string)).all();

    if (meet.phase === 'draft') {
      // In draft: only allow direct selection if there's exactly 1 candidate
      if (candidates.length > 1) {
        throw new AppError(400, 'Cannot directly select a book when there are multiple candidates. Start the voting phase instead.');
      }
      // Verify the bookId is the single candidate
      // (with none, any book would pass and bypass the candidate list)
      if (candidates.length === 0 || candidates[0].bookId !== bookId) {
        throw new AppError(400, 'Can only select the sole candidate book');
      }
    } else if (meet.phase === 'voting') {
      // In voting: only after reveal, and only from top scorers
      if (!meet.votingPointsRevealed) {
        throw new AppError(400, 'Scores must be revealed before selecting a book');
      }

      if (candidates.length === 0) {
        throw new AppError(400, 'No candidates to select from');
      }

      if (!getTopCandidateBookIds(meet.id).includes(bookId)) {
        throw new AppError(400, 'Can only select a book that has the highest number of votes');
      }
    } else {
      throw new AppError(400, 'Cannot select a book in this phase');
    }

    const now = new Date().toISOString();
    db.update(schema.meets)
      .set({ selectedBookId: bookId, updatedAt: now })
      .where(eq(schema.meets.id, req.params.id as string))
      .run();

    // Check if already selected elsewhere
    const alreadySelected = db
      .select({ id: schema.meets.id })
      .from(schema.meets)
      .where(and(
        eq(schema.meets.selectedBookId, bookId),
        eq(schema.meets.phase, 'completed'),
      ))
      .all();

    res.json({ selectedBookId: bookId, alreadySelectedInMeet: alreadySelected.length > 0 });
  } catch (err) {
    next(err);
  }
});
