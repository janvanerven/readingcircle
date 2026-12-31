import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, and, sql, inArray } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import type { MeetPhase } from '@readingcircle/shared';
import { idField, isoDate, optionalText, parseBody, z } from '../../utils/body';
import { isSmtpConfigured, sendVotingOpenedEmail, sendBookSelectedEmail } from '../../services/email';
import { getGeneralSettings } from '../../services/settings';
import { activeMembers, describeReminders, getPendingVoters } from '../../services/reminders';
import { getMeetLabel, isHostOrAdmin } from './shared';

const MEET_PHASES = ['draft', 'voting', 'reading', 'completed', 'cancelled'] as const satisfies readonly MeetPhase[];

const MEET_TEXT_FIELDS = {
  location: optionalText('Location', 500),
  description: optionalText('Description', 2000),
};

/** A meet itself: list, detail, create, edit, move between phases, delete. */
export const coreRoutes = Router();

// List all meets
coreRoutes.get('/', (req: Request, res: Response) => {
  // What the reader still has to do, so that the home page can say so
  const todo = new Map(db.select().from(schema.meets).where(eq(schema.meets.phase, 'voting')).all()
    .map(meet => [meet.id, getPendingVoters(meet).find(p => p.userId === req.user!.id)?.tasks ?? []]));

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
      todo: todo.get(m.id) ?? [],
    }));

  res.json(meets);
});

// Get meet detail
coreRoutes.get('/:id', (req: Request, res: Response, next: NextFunction) => {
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

    const record = db.select().from(schema.meets).where(eq(schema.meets.id, meet.id)).get()!;
    const general = getGeneralSettings();

    res.json({
      ...meet,
      label: getMeetLabel(meet.hostUsername!, meet.selectedBookTitle),
      candidates: candidatesFinal,
      dateOptions: dateOptionsWithVotes,
      top5Entries,
      voteStatus,
      myVotes,
      emailEnabled: isSmtpConfigured(),
      emailRecipients: activeMembers().filter(m => m.email).length,
      votingAnnounced: !!record.votingNotifiedAt,
      reminderDays: isSmtpConfigured() && general.remindersEnabled ? general.reminderDays : null,
      reminders: describeReminders(record),
    });
  } catch (err) {
    next(err);
  }
});

// Create a meet
coreRoutes.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { location, description } = parseBody(req, MEET_TEXT_FIELDS);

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
      label: `Meet hosted by ${req.user!.username}`,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    next(err);
  }
});

// Update meet
coreRoutes.put('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can update this meet');
    }

    const changes: Record<string, unknown> = req.body ?? {};
    // The book is only chosen through candidates/select or candidates/resolve-tie
    if (changes.selectedBookId !== undefined) {
      throw new AppError(400, 'Use the candidate selection to choose a book');
    }
    const { hostId, selectedDate, location, description } = parseBody(req, {
      hostId: idField('Invalid host user').optional(),
      selectedDate: isoDate.nullable().optional(),
      ...MEET_TEXT_FIELDS,
    });
    const isClosed = meet.phase === 'completed' || meet.phase === 'cancelled';
    // One exception: a completed meet without a date (an imported one) can still be given its date
    const addsMissingDate = meet.phase === 'completed' && !meet.selectedDate
      && typeof selectedDate === 'string' && Object.keys(changes).every(key => key === 'selectedDate');
    if (isClosed && !addsMissingDate) {
      throw new AppError(400, `A ${meet.phase} meet can no longer be edited`);
    }
    if (meet.phase === 'reading' && selectedDate === null) {
      throw new AppError(400, 'A meet in the reading phase must keep a date');
    }
    const now = new Date().toISOString();

    if (hostId !== undefined) {
      const hostUser = db.select({ id: schema.users.id }).from(schema.users)
        .where(and(eq(schema.users.id, hostId), eq(schema.users.isTemporary, false), sql`${schema.users.disabledAt} IS NULL`)).get();
      if (!hostUser) throw new AppError(400, 'Invalid host user');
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
coreRoutes.post('/:id/phase', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meetId = req.params.id as string;
    const { phase } = parseBody(req, { phase: z.enum(MEET_PHASES) }, 'Invalid phase');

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
          ...(phase === 'voting' && { votingStartedAt: now, autoReminderAt: null, manualReminderAt: null }),
          ...(phase === 'draft' && { votingPointsRevealed: false }),
          ...(clearSelectedBook && { selectedBookId: null }),
          updatedAt: now,
        })
        .where(eq(schema.meets.id, meetId))
        .run();

      return { phase, meet, announceVoting };
    })();

    // Send email notifications OUTSIDE transaction (fire-and-forget)
    const recipients = activeMembers().filter(m => m.email);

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
coreRoutes.delete('/:id', (req: Request, res: Response, next: NextFunction) => {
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
