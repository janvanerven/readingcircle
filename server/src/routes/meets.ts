import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { authenticate, requireSetupComplete, requireAdmin } from '../middleware/auth';
import { db, schema, sqlite } from '../db';
import { eq, ne, and, sql, inArray } from 'drizzle-orm';
import { AppError } from '../middleware/error';
import { VOTING_POINTS_TOTAL, type AvailabilityStatus } from '@readingcircle/shared';
import { isNonEmptyString, isValidAvailability, isValidIsoDate } from '../utils/validation';
import { sendVotingOpenedEmail, sendBookSelectedEmail } from '../services/email';

export const meetRoutes = Router();

meetRoutes.use(authenticate);
meetRoutes.use(requireSetupComplete);

function isHostOrAdmin(meet: { hostId: string }, userId: string, isAdmin: boolean): boolean {
  return meet.hostId === userId || isAdmin;
}

// Request bodies are untyped JSON: anything but text, null or nothing is a client error
function optionalText(value: unknown, name: string, maxLength: number): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') throw new AppError(400, `${name} must be text`);
  if (value.length > maxLength) throw new AppError(400, `${name} must be under ${maxLength} characters`);
  return value;
}

function getMeetLabel(hostUsername: string, selectedBookTitle: string | null): string {
  return selectedBookTitle
    ? `${selectedBookTitle} at ${hostUsername}`
    : `Draft Meet by ${hostUsername}`;
}

// Book ids of the candidates sharing the highest point total
function getTopCandidateBookIds(meetId: string): string[] {
  const candidates = db.select().from(schema.meetCandidates)
    .where(eq(schema.meetCandidates.meetId, meetId)).all();
  // B5: Batch query instead of N+1 per-candidate
  const votes = db.select({
    candidateId: schema.meetCandidateVotes.candidateId,
    points: schema.meetCandidateVotes.points,
  })
    .from(schema.meetCandidateVotes)
    .where(eq(schema.meetCandidateVotes.meetId, meetId))
    .all();
  const pointsByCandidate = new Map<string, number>();
  for (const v of votes) {
    pointsByCandidate.set(v.candidateId, (pointsByCandidate.get(v.candidateId) || 0) + v.points);
  }
  const maxPoints = Math.max(...candidates.map(c => pointsByCandidate.get(c.id) || 0));
  return candidates
    .filter(c => (pointsByCandidate.get(c.id) || 0) === maxPoints)
    .map(c => c.bookId);
}

// List all meets
meetRoutes.get('/', (_req: Request, res: Response) => {
  const meets = db
    .select({
      id: schema.meets.id,
      hostId: schema.meets.hostId,
      hostUsername: schema.users.username,
      phase: schema.meets.phase,
      selectedBookId: schema.meets.selectedBookId,
      selectedBookTitle: schema.books.title,
      selectedDate: schema.meets.selectedDate,
      location: schema.meets.location,
      description: schema.meets.description,
      votingPointsRevealed: schema.meets.votingPointsRevealed,
      createdAt: schema.meets.createdAt,
      updatedAt: schema.meets.updatedAt,
    })
    .from(schema.meets)
    .leftJoin(schema.users, eq(schema.meets.hostId, schema.users.id))
    .leftJoin(schema.books, eq(schema.meets.selectedBookId, schema.books.id))
    .all()
    .map(m => ({
      ...m,
      label: getMeetLabel(m.hostUsername!, m.selectedBookTitle),
    }));

  res.json(meets);
});

// Get latest Top 5 per member (from the most recent meet that has top5 entries)
// NOTE: Must be registered BEFORE /:id to avoid being shadowed by the parametric route
meetRoutes.get('/top5/latest', (_req: Request, res: Response, next: NextFunction) => {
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
// NOTE: Must be registered BEFORE /:id to avoid being shadowed by the parametric route
meetRoutes.get('/top5/aggregate', (_req: Request, res: Response, next: NextFunction) => {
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

// Get meet detail
meetRoutes.get('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db
      .select({
        id: schema.meets.id,
        hostId: schema.meets.hostId,
        hostUsername: schema.users.username,
        phase: schema.meets.phase,
        selectedBookId: schema.meets.selectedBookId,
        selectedBookTitle: schema.books.title,
        selectedDate: schema.meets.selectedDate,
        location: schema.meets.location,
        description: schema.meets.description,
        votingPointsRevealed: schema.meets.votingPointsRevealed,
        createdAt: schema.meets.createdAt,
        updatedAt: schema.meets.updatedAt,
      })
      .from(schema.meets)
      .leftJoin(schema.users, eq(schema.meets.hostId, schema.users.id))
      .leftJoin(schema.books, eq(schema.meets.selectedBookId, schema.books.id))
      .where(eq(schema.meets.id, req.params.id as string))
      .get();

    if (!meet) throw new AppError(404, 'Meet not found');

    // Candidates
    const candidates = db
      .select({
        id: schema.meetCandidates.id,
        meetId: schema.meetCandidates.meetId,
        bookId: schema.meetCandidates.bookId,
        bookTitle: schema.books.title,
        bookAuthor: schema.books.author,
        bookCoverUrl: schema.books.coverUrl,
        motivation: schema.meetCandidates.motivation,
        addedBy: schema.meetCandidates.addedBy,
        addedByUsername: schema.users.username,
      })
      .from(schema.meetCandidates)
      .leftJoin(schema.books, eq(schema.meetCandidates.bookId, schema.books.id))
      .leftJoin(schema.users, eq(schema.meetCandidates.addedBy, schema.users.id))
      .where(eq(schema.meetCandidates.meetId, req.params.id as string))
      .all();

    // Batch: which candidate books were already selected in completed meets
    const completedSelections = db
      .select({ selectedBookId: schema.meets.selectedBookId })
      .from(schema.meets)
      .where(eq(schema.meets.phase, 'completed'))
      .all();
    const completedBookIds = new Set(completedSelections.map(m => m.selectedBookId).filter(Boolean));

    // Batch: vote points for all candidates in this meet
    const allVotes = db
      .select({
        candidateId: schema.meetCandidateVotes.candidateId,
        points: schema.meetCandidateVotes.points,
      })
      .from(schema.meetCandidateVotes)
      .where(eq(schema.meetCandidateVotes.meetId, req.params.id as string))
      .all();
    const pointsByCandidateId = new Map<string, number>();
    for (const v of allVotes) {
      pointsByCandidateId.set(v.candidateId, (pointsByCandidateId.get(v.candidateId) || 0) + v.points);
    }

    // Batch: readByUsers for all candidate books (B4: use SQL inArray)
    const candidateBookIds = [...new Set(candidates.map(c => c.bookId))];
    const allReadByUsers = candidateBookIds.length > 0
      ? db.select({ bookId: schema.userBooks.bookId, userId: schema.userBooks.userId, username: schema.users.username })
          .from(schema.userBooks)
          .leftJoin(schema.users, eq(schema.userBooks.userId, schema.users.id))
          .where(inArray(schema.userBooks.bookId, candidateBookIds))
          .all()
      : [];
    const readByBookId = new Map<string, { id: string; username: string | null }[]>();
    for (const r of allReadByUsers) {
      const existing = readByBookId.get(r.bookId) || [];
      existing.push({ id: r.userId, username: r.username });
      readByBookId.set(r.bookId, existing);
    }

    const showPoints = meet.votingPointsRevealed || meet.phase === 'reading' || meet.phase === 'completed';
    const candidatesFinal = candidates.map(c => ({
      ...c,
      alreadySelectedInMeet: completedBookIds.has(c.bookId),
      ...(showPoints ? { points: pointsByCandidateId.get(c.id) || 0 } : {}),
      readByUsers: readByBookId.get(c.bookId) || [],
    }));

    // Vote status (who has voted)
    const allUsers = db.select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(and(
        eq(schema.users.isTemporary, false),
        // Removed members are only listed where they voted
        sql`(${schema.users.disabledAt} IS NULL OR ${schema.users.id} IN (SELECT user_id FROM meet_candidate_votes WHERE meet_id = ${req.params.id as string}))`,
      ))
      .all();

    const usersWhoVoted = db
      .select({ userId: schema.meetCandidateVotes.userId })
      .from(schema.meetCandidateVotes)
      .where(eq(schema.meetCandidateVotes.meetId, req.params.id as string))
      .all();

    const votedUserIds = new Set(usersWhoVoted.map(v => v.userId));
    const voteStatus = allUsers.map(u => ({
      userId: u.id,
      username: u.username,
      hasVoted: votedUserIds.has(u.id),
    }));

    // Date options with batched votes
    const dateOptions = db
      .select()
      .from(schema.meetDateOptions)
      .where(eq(schema.meetDateOptions.meetId, req.params.id as string))
      .all();

    // B4: Use SQL inArray instead of JS filtering
    const dateOptionIds = dateOptions.map(o => o.id);
    const allDateVotes = dateOptionIds.length > 0
      ? db.select({
          dateOptionId: schema.meetDateVotes.dateOptionId,
          userId: schema.meetDateVotes.userId,
          username: schema.users.username,
          availability: schema.meetDateVotes.availability,
        })
        .from(schema.meetDateVotes)
        .leftJoin(schema.users, eq(schema.meetDateVotes.userId, schema.users.id))
        .where(inArray(schema.meetDateVotes.dateOptionId, dateOptionIds))
        .all()
      : [];
    const dateVotesByOptionId = new Map<string, typeof allDateVotes>();
    for (const v of allDateVotes) {
      const existing = dateVotesByOptionId.get(v.dateOptionId) || [];
      existing.push(v);
      dateVotesByOptionId.set(v.dateOptionId, existing);
    }

    const dateOptionsWithVotes = dateOptions.map(opt => ({
      ...opt,
      votes: dateVotesByOptionId.get(opt.id) || [],
    }));

    // Top 5
    const top5Entries = db
      .select({
        id: schema.meetTop5.id,
        meetId: schema.meetTop5.meetId,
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
      .where(eq(schema.meetTop5.meetId, req.params.id as string))
      .all();

    // Get current user's own votes (always visible to them)
    const myVotes = db
      .select({
        candidateId: schema.meetCandidateVotes.candidateId,
        points: schema.meetCandidateVotes.points,
      })
      .from(schema.meetCandidateVotes)
      .where(and(
        eq(schema.meetCandidateVotes.meetId, req.params.id as string),
        eq(schema.meetCandidateVotes.userId, req.user!.id),
      ))
      .all();

    res.json({
      ...meet,
      label: getMeetLabel(meet.hostUsername!, meet.selectedBookTitle),
      candidates: candidatesFinal,
      dateOptions: dateOptionsWithVotes,
      top5Entries,
      voteStatus,
      myVotes,
    });
  } catch (err) {
    next(err);
  }
});

// Create a meet
meetRoutes.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const location = optionalText(req.body.location, 'Location', 500);
    const description = optionalText(req.body.description, 'Description', 2000);

    const id = randomUUID();
    const now = new Date().toISOString();

    db.insert(schema.meets).values({
      id,
      hostId: req.user!.id,
      phase: 'draft',
      location: location || null,
      description: description || null,
      createdAt: now,
      updatedAt: now,
    }).run();

    res.status(201).json({
      id,
      hostId: req.user!.id,
      hostUsername: req.user!.username,
      phase: 'draft',
      selectedBookId: null,
      selectedBookTitle: null,
      selectedDate: null,
      location: location || null,
      description: description || null,
      votingPointsRevealed: false,
      label: `Draft Meet by ${req.user!.username}`,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    next(err);
  }
});

// Update meet
meetRoutes.put('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can update this meet');
    }

    const { hostId, selectedDate } = req.body;
    // The book is only chosen through candidates/select or candidates/resolve-tie
    if (req.body.selectedBookId !== undefined) {
      throw new AppError(400, 'Use the candidate selection to choose a book');
    }
    const isClosed = meet.phase === 'completed' || meet.phase === 'cancelled';
    if (isClosed) {
      throw new AppError(400, `A ${meet.phase} meet can no longer be edited`);
    }
    if (meet.phase === 'reading' && selectedDate === null) {
      throw new AppError(400, 'A meet in the reading phase must keep a date');
    }
    // B6: Input validation
    const location = optionalText(req.body.location, 'Location', 500);
    const description = optionalText(req.body.description, 'Description', 2000);
    const now = new Date().toISOString();

    if (hostId !== undefined) {
      if (!isNonEmptyString(hostId)) throw new AppError(400, 'Invalid host user');
      const hostUser = db.select({ id: schema.users.id }).from(schema.users)
        .where(and(eq(schema.users.id, hostId), eq(schema.users.isTemporary, false), sql`${schema.users.disabledAt} IS NULL`)).get();
      if (!hostUser) throw new AppError(400, 'Invalid host user');
    }
    if (selectedDate !== undefined && selectedDate !== null && !isValidIsoDate(selectedDate)) {
      throw new AppError(400, 'Invalid date/time value');
    }

    db.update(schema.meets)
      .set({
        ...(hostId !== undefined && { hostId }),
        ...(location !== undefined && { location }),
        ...(description !== undefined && { description }),
        ...(selectedDate !== undefined && { selectedDate }),
        updatedAt: now,
      })
      .where(eq(schema.meets.id, req.params.id as string))
      .run();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Advance phase
meetRoutes.post('/:id/phase', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meetId = req.params.id as string;
    const { phase } = req.body;

    const result = sqlite.transaction(() => {
      const meet = db.select().from(schema.meets).where(eq(schema.meets.id, meetId)).get();
      if (!meet) throw new AppError(404, 'Meet not found');
      if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
        throw new AppError(403, 'Only the host or an admin can change the phase');
      }

      const validTransitions: Record<string, string[]> = {
        draft: ['voting', 'reading', 'cancelled'],
        voting: ['draft', 'reading', 'cancelled'],
        reading: ['completed', 'cancelled'],
      };

      const allowed = validTransitions[meet.phase];
      if (!allowed || !allowed.includes(phase)) {
        throw new AppError(400, `Cannot transition from ${meet.phase} to ${phase}`);
      }

      let clearSelectedBook = false;
      // Voting needs something to vote on, otherwise the meet gets stuck
      if (phase === 'voting') {
        const candidateCount = db.select({ id: schema.meetCandidates.id }).from(schema.meetCandidates)
          .where(eq(schema.meetCandidates.meetId, meetId)).all().length;
        const dateOptionCount = db.select({ id: schema.meetDateOptions.id }).from(schema.meetDateOptions)
          .where(eq(schema.meetDateOptions.meetId, meetId)).all().length;
        if (candidateCount < 2 && dateOptionCount < 2) {
          throw new AppError(400, 'Add at least 2 candidate books or 2 date options before starting the vote');
        }
        // A book picked while it was the only candidate would hide the vote
        clearSelectedBook = candidateCount >= 2;
      }

      // Back to draft: candidates may change, so the point votes are discarded
      if (phase === 'draft') {
        if (meet.votingPointsRevealed) {
          throw new AppError(400, 'Cannot go back to draft after scores are revealed');
        }
        db.delete(schema.meetCandidateVotes)
          .where(eq(schema.meetCandidateVotes.meetId, meetId))
          .run();
      }

      // Validate transition to reading: must have selected book and date
      if (phase === 'reading') {
        const updatedMeet = db.select().from(schema.meets).where(eq(schema.meets.id, meetId)).get();
        if (!updatedMeet?.selectedBookId) {
          throw new AppError(400, 'A book must be selected before moving to the reading phase');
        }
        if (!updatedMeet?.selectedDate) {
          throw new AppError(400, 'A date must be selected before moving to the reading phase');
        }
      }

      const now = new Date().toISOString();
      // Announced once per meet, even after a trip back to draft
      const announceVoting = phase === 'voting' && !meet.votingNotifiedAt;
      db.update(schema.meets)
        .set({
          phase,
          ...(announceVoting && { votingNotifiedAt: now }),
          ...(phase === 'draft' && { votingPointsRevealed: false }),
          ...(clearSelectedBook && { selectedBookId: null }),
          updatedAt: now,
        })
        .where(eq(schema.meets.id, meetId))
        .run();

      return { phase, meet, announceVoting };
    })();

    // Send email notifications OUTSIDE transaction (fire-and-forget)
    const recipients = db.select({ email: schema.users.email, locale: schema.users.locale })
      .from(schema.users)
      .where(and(eq(schema.users.isTemporary, false), sql`${schema.users.disabledAt} IS NULL`))
      .all();

    if (result.announceVoting) {
      const host = db.select({ username: schema.users.username })
        .from(schema.users).where(eq(schema.users.id, result.meet.hostId)).get();
      const candidates = db.select({ title: schema.books.title, author: schema.books.author })
        .from(schema.meetCandidates)
        .leftJoin(schema.books, eq(schema.meetCandidates.bookId, schema.books.id))
        .where(eq(schema.meetCandidates.meetId, meetId))
        .all()
        .map(c => ({ title: c.title!, author: c.author! }));

      for (const r of recipients) {
        sendVotingOpenedEmail(r.email, host?.username || 'Unknown', meetId, candidates, r.locale)
          .catch(err => console.error('Failed to send voting notification to', r.email, err));
      }
    } else if (result.phase === 'reading') {
      const updatedMeet = db.select({
        selectedBookId: schema.meets.selectedBookId,
        selectedDate: schema.meets.selectedDate,
      }).from(schema.meets).where(eq(schema.meets.id, meetId)).get();

      const book = updatedMeet?.selectedBookId
        ? db.select({ title: schema.books.title, author: schema.books.author })
            .from(schema.books).where(eq(schema.books.id, updatedMeet.selectedBookId)).get()
        : null;

      if (book) {
        for (const r of recipients) {
          sendBookSelectedEmail(r.email, book.title, book.author, updatedMeet?.selectedDate || null, meetId, r.locale)
            .catch(err => console.error('Failed to send book selected notification to', r.email, err));
        }
      }
    }

    res.json({ phase: result.phase });
  } catch (err) {
    next(err);
  }
});

// Delete/cancel meet
meetRoutes.delete('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can delete this meet');
    }

    // A9: Prevent deletion of completed meets
    if (meet.phase === 'completed') {
      throw new AppError(400, 'Completed meets cannot be deleted');
    }

    db.delete(schema.meets).where(eq(schema.meets.id, req.params.id as string)).run();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// === Import Historical Meets ===

meetRoutes.post('/import', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { meets: rows } = req.body as { meets: { sequence: number; host: string; book: string }[] };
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

// === Candidates ===

// Add candidate
meetRoutes.post('/:id/candidates', (req: Request, res: Response, next: NextFunction) => {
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
meetRoutes.delete('/:id/candidates/:candidateId', (req: Request, res: Response, next: NextFunction) => {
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
meetRoutes.post('/:id/candidates/select', (req: Request, res: Response, next: NextFunction) => {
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

// === Voting ===

// Submit/update votes
meetRoutes.post('/:id/votes', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'voting') throw new AppError(400, 'Voting is only allowed during the voting phase');
    if (meet.votingPointsRevealed) throw new AppError(400, 'Votes cannot be changed after scores are revealed');

    const { votes } = req.body as { votes: { candidateId: string; points: number }[] };
    if (!votes || !Array.isArray(votes)) throw new AppError(400, 'votes array is required');

    // Validate each vote has a non-negative integer for points
    for (const vote of votes) {
      if (!vote || typeof vote !== 'object' || !isNonEmptyString(vote.candidateId)) {
        throw new AppError(400, 'Each vote requires a candidateId');
      }
      if (!Number.isInteger(vote.points) || vote.points < 0) {
        throw new AppError(400, 'Each vote must have a non-negative integer for points');
      }
    }

    // Check for duplicate candidateIds
    const candidateIds = new Set(votes.map(v => v.candidateId));
    if (candidateIds.size !== votes.length) {
      throw new AppError(400, 'Duplicate candidate votes are not allowed');
    }

    const totalPoints = votes.reduce((sum, v) => sum + v.points, 0);
    if (totalPoints !== VOTING_POINTS_TOTAL) {
      throw new AppError(400, `You must distribute exactly ${VOTING_POINTS_TOTAL} points (you distributed ${totalPoints})`);
    }

    // B5: Batch validate all candidates belong to this meet
    const meetCandidates = db.select({ id: schema.meetCandidates.id })
      .from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.meetId, req.params.id as string))
      .all();
    const validCandidateIds = new Set(meetCandidates.map(c => c.id));
    for (const vote of votes) {
      if (!validCandidateIds.has(vote.candidateId)) {
        throw new AppError(400, `Candidate ${vote.candidateId} not found in this meet`);
      }
    }

    // B3: Wrap vote submission in transaction
    const submitVotes = sqlite.transaction(() => {
      db.delete(schema.meetCandidateVotes)
        .where(and(
          eq(schema.meetCandidateVotes.meetId, req.params.id as string),
          eq(schema.meetCandidateVotes.userId, req.user!.id),
        ))
        .run();

      for (const vote of votes) {
        if (vote.points > 0) {
          db.insert(schema.meetCandidateVotes).values({
            id: randomUUID(),
            meetId: req.params.id as string,
            candidateId: vote.candidateId,
            userId: req.user!.id,
            points: vote.points,
          }).run();
        }
      }
    });

    submitVotes();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Vote status
meetRoutes.get('/:id/votes/status', (req: Request, res: Response, next: NextFunction) => {
  try {
    const allUsers = db.select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(and(
        eq(schema.users.isTemporary, false),
        // Removed members are only listed where they voted
        sql`(${schema.users.disabledAt} IS NULL OR ${schema.users.id} IN (SELECT user_id FROM meet_candidate_votes WHERE meet_id = ${req.params.id as string}))`,
      ))
      .all();

    const usersWhoVoted = db
      .select({ userId: schema.meetCandidateVotes.userId })
      .from(schema.meetCandidateVotes)
      .where(eq(schema.meetCandidateVotes.meetId, req.params.id as string))
      .all();

    const votedUserIds = new Set(usersWhoVoted.map(v => v.userId));

    res.json(allUsers.map(u => ({
      userId: u.id,
      username: u.username,
      hasVoted: votedUserIds.has(u.id),
    })));
  } catch (err) {
    next(err);
  }
});

// Reveal scores
meetRoutes.post('/:id/votes/reveal', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can reveal scores');
    }
    if (meet.phase !== 'voting') throw new AppError(400, 'Scores can only be revealed during the voting phase');
    const hasCandidates = db.select({ id: schema.meetCandidates.id }).from(schema.meetCandidates)
      .where(eq(schema.meetCandidates.meetId, meet.id)).get();
    if (!hasCandidates) throw new AppError(400, 'There are no candidates to reveal scores for');

    const now = new Date().toISOString();
    db.update(schema.meets)
      .set({ votingPointsRevealed: true, updatedAt: now })
      .where(eq(schema.meets.id, req.params.id as string))
      .run();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Resolve tie
meetRoutes.post('/:id/candidates/resolve-tie', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can resolve a tie');
    }

    if (meet.phase !== 'voting') throw new AppError(400, 'Ties can only be resolved during the voting phase');
    if (!meet.votingPointsRevealed) throw new AppError(400, 'Scores must be revealed before resolving a tie');

    const { bookId } = req.body;
    if (!isNonEmptyString(bookId)) throw new AppError(400, 'bookId is required');

    // Validate bookId is a candidate in this meet
    const candidate = db.select().from(schema.meetCandidates)
      .where(and(
        eq(schema.meetCandidates.meetId, req.params.id as string),
        eq(schema.meetCandidates.bookId, bookId),
      )).get();
    if (!candidate) throw new AppError(400, 'The selected book is not a candidate in this meet');

    const topBookIds = getTopCandidateBookIds(meet.id);
    if (topBookIds.length < 2) throw new AppError(400, 'There is no tie to resolve');
    if (!topBookIds.includes(bookId)) {
      throw new AppError(400, 'Can only select one of the tied top-scoring books');
    }

    const now = new Date().toISOString();
    db.update(schema.meets)
      .set({ selectedBookId: bookId, updatedAt: now })
      .where(eq(schema.meets.id, req.params.id as string))
      .run();

    res.json({ selectedBookId: bookId });
  } catch (err) {
    next(err);
  }
});

// === Date Options & Availability Poll ===

// Add date option
meetRoutes.post('/:id/date-options', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'draft') throw new AppError(400, 'Date options can only be added during the draft phase');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can add date options');
    }

    const { dateTime } = req.body;
    if (!dateTime) throw new AppError(400, 'dateTime is required');
    // B6: Validate dateTime
    if (!isValidIsoDate(dateTime)) {
      throw new AppError(400, 'Invalid date/time value');
    }

    const id = randomUUID();
    db.insert(schema.meetDateOptions).values({
      id,
      meetId: req.params.id as string,
      dateTime,
    }).run();

    res.status(201).json({ id, meetId: req.params.id as string, dateTime, votes: [] });
  } catch (err) {
    next(err);
  }
});

// Remove date option
meetRoutes.delete('/:id/date-options/:optionId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'draft') throw new AppError(400, 'Date options can only be removed during the draft phase');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can remove date options');
    }

    // A3: Scope delete to this meet to prevent IDOR
    const optionFilter = and(
      eq(schema.meetDateOptions.id, req.params.optionId as string),
      eq(schema.meetDateOptions.meetId, req.params.id as string),
    );
    const option = db.select({ dateTime: schema.meetDateOptions.dateTime })
      .from(schema.meetDateOptions).where(optionFilter).get();
    db.delete(schema.meetDateOptions).where(optionFilter).run();

    // The chosen date goes with its option, or the meet would keep a date nobody can change
    if (option && option.dateTime === meet.selectedDate) {
      db.update(schema.meets)
        .set({ selectedDate: null, updatedAt: new Date().toISOString() })
        .where(eq(schema.meets.id, req.params.id as string))
        .run();
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Submit/update availability votes
meetRoutes.put('/:id/date-votes', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'voting') throw new AppError(400, 'Availability voting is only allowed during the voting phase');

    const { votes } = req.body as { votes: { dateOptionId: string; availability: string }[] };
    if (!votes || !Array.isArray(votes)) throw new AppError(400, 'votes array is required');

    for (const vote of votes) {
      if (!vote || typeof vote !== 'object' || !isNonEmptyString(vote.dateOptionId)) {
        throw new AppError(400, 'Each vote requires a dateOptionId');
      }
      if (!isValidAvailability(vote.availability)) {
        throw new AppError(400, 'Invalid availability value. Must be: available, not_available, maybe, or no_response');
      }
    }

    // Validate all dateOptionIds belong to this meet
    const validOptionIds = new Set(
      db.select({ id: schema.meetDateOptions.id })
        .from(schema.meetDateOptions)
        .where(eq(schema.meetDateOptions.meetId, req.params.id as string))
        .all()
        .map(o => o.id)
    );

    for (const vote of votes) {
      if (!validOptionIds.has(vote.dateOptionId)) {
        throw new AppError(400, `Date option ${vote.dateOptionId} does not belong to this meet`);
      }
    }

    // B3: Wrap date vote upsert in transaction
    const submitDateVotes = sqlite.transaction(() => {
      for (const vote of votes) {
        const existing = db.select().from(schema.meetDateVotes)
          .where(and(
            eq(schema.meetDateVotes.dateOptionId, vote.dateOptionId),
            eq(schema.meetDateVotes.userId, req.user!.id),
          ))
          .get();

        if (existing) {
          db.update(schema.meetDateVotes)
            .set({ availability: vote.availability as AvailabilityStatus })
            .where(eq(schema.meetDateVotes.id, existing.id))
            .run();
        } else {
          db.insert(schema.meetDateVotes).values({
            id: randomUUID(),
            dateOptionId: vote.dateOptionId,
            userId: req.user!.id,
            availability: vote.availability as AvailabilityStatus,
          }).run();
        }
      }
    });

    submitDateVotes();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Select final date
meetRoutes.post('/:id/date-options/select', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can select a date');
    }
    if (meet.phase === 'completed' || meet.phase === 'cancelled') {
      throw new AppError(400, `The date of a ${meet.phase} meet cannot be changed`);
    }

    const { dateOptionId } = req.body;
    if (!isNonEmptyString(dateOptionId)) throw new AppError(400, 'dateOptionId is required');

    // A3: Scope lookup to this meet to prevent IDOR
    const option = db.select().from(schema.meetDateOptions).where(and(
      eq(schema.meetDateOptions.id, dateOptionId),
      eq(schema.meetDateOptions.meetId, req.params.id as string),
    )).get();
    if (!option) throw new AppError(404, 'Date option not found');

    const now = new Date().toISOString();
    db.update(schema.meets)
      .set({ selectedDate: option.dateTime, updatedAt: now })
      .where(eq(schema.meets.id, req.params.id as string))
      .run();

    res.json({ selectedDate: option.dateTime });
  } catch (err) {
    next(err);
  }
});

// === Top 5 ===

// Submit top 5
meetRoutes.post('/:id/top5', (req: Request, res: Response, next: NextFunction) => {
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

