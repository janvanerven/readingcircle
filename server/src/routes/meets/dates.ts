import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { db, schema, sqlite } from '../../db';
import { eq, and } from 'drizzle-orm';
import { AppError } from '../../middleware/error';
import { type AvailabilityStatus } from '@readingcircle/shared';
import { isNonEmptyString, isValidAvailability, isValidIsoDate } from '../../utils/validation';
import { isHostOrAdmin } from './shared';

/** Date options and the availability poll. */
export const dateRoutes = Router();

// Add date option
dateRoutes.post('/:id/date-options', (req: Request, res: Response, next: NextFunction) => {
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
dateRoutes.delete('/:id/date-options/:optionId', (req: Request, res: Response, next: NextFunction) => {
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
dateRoutes.put('/:id/date-votes', (req: Request, res: Response, next: NextFunction) => {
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
dateRoutes.post('/:id/date-options/select', (req: Request, res: Response, next: NextFunction) => {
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
