import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, and } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { idField, listOf, parseBody, z } from '../../utils/body';
import { VOTING_POINTS_TOTAL } from '@readingcircle/shared';
import { getTopCandidateBookIds, isHostOrAdmin } from './shared';

const POINTS_MESSAGE = 'Each vote must have a non-negative integer for points';

/** Blind point voting on the candidates, the reveal, starting over and tie-breaking. */
export const voteRoutes = Router();

// Submit/update votes
voteRoutes.post('/:id/votes', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (meet.phase !== 'voting') throw new AppError(400, 'Voting is only allowed during the voting phase');
    if (meet.votingPointsRevealed) throw new AppError(400, 'Votes cannot be changed after scores are revealed');

    const { votes } = parseBody(req, {
      votes: listOf({
        candidateId: idField('Each vote requires a candidateId'),
        points: z.number({ error: POINTS_MESSAGE }).int(POINTS_MESSAGE).min(0, POINTS_MESSAGE),
      }, 'votes array is required', 'Each vote requires a candidateId'),
    });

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

// Reveal scores
voteRoutes.post('/:id/votes/reveal', (req: Request, res: Response, next: NextFunction) => {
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

// Start the vote over after a reveal: clears every point vote and makes voting blind again
voteRoutes.post('/:id/votes/reset', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meetId = req.params.id as string;
    sqlite.transaction(() => {
      const meet = db.select().from(schema.meets).where(eq(schema.meets.id, meetId)).get();
      if (!meet) throw new AppError(404, 'Meet not found');
      if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
        throw new AppError(403, 'Only the host or an admin can reset the voting');
      }
      if (meet.phase !== 'voting') throw new AppError(400, 'Voting can only be reset during the voting phase');
      if (!meet.votingPointsRevealed) throw new AppError(400, 'Voting can only be reset after scores are revealed');

      db.delete(schema.meetCandidateVotes)
        .where(eq(schema.meetCandidateVotes.meetId, meetId))
        .run();
      // A book picked on the old scores no longer stands, and the reminders start over with the vote
      const now = new Date().toISOString();
      db.update(schema.meets)
        .set({
          votingPointsRevealed: false, selectedBookId: null, updatedAt: now,
          votingStartedAt: now, autoReminderAt: null, manualReminderAt: null,
        })
        .where(eq(schema.meets.id, meetId))
        .run();
    })();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Resolve tie
voteRoutes.post('/:id/candidates/resolve-tie', (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can resolve a tie');
    }

    if (meet.phase !== 'voting') throw new AppError(400, 'Ties can only be resolved during the voting phase');
    if (!meet.votingPointsRevealed) throw new AppError(400, 'Scores must be revealed before resolving a tie');

    const { bookId } = parseBody(req, { bookId: idField('bookId is required') });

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
