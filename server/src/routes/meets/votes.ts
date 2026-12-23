import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, and, sql } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { VOTING_POINTS_TOTAL } from '@readingcircle/shared';
import { isNonEmptyString } from '../../utils/validation';
import { getTopCandidateBookIds, isHostOrAdmin } from './shared';

/** Blind point voting on the candidates, the reveal and tie-breaking. */
export const voteRoutes = Router();

// Submit/update votes
voteRoutes.post('/:id/votes', (req: Request, res: Response, next: NextFunction) => {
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
voteRoutes.get('/:id/votes/status', (req: Request, res: Response, next: NextFunction) => {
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
