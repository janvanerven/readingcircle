import { Router, Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db, schema } from '../../db';
import { AppError } from '../../middleware/error';
import { isSmtpConfigured } from '../../services/email';
import { getPendingVoters, sendReminders } from '../../services/reminders';
import { isHostOrAdmin } from './shared';

/** Reminding the members who have not voted, by hand. The automatic reminder is in services/reminders.ts. */
export const reminderRoutes = Router();

// Long enough that a second press, or a second host, does not mail everyone twice
const PAUSE_MS = 60 * 60 * 1000;

reminderRoutes.post('/:id/reminders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const meet = db.select().from(schema.meets).where(eq(schema.meets.id, req.params.id as string)).get();
    if (!meet) throw new AppError(404, 'Meet not found');
    if (!isHostOrAdmin(meet, req.user!.id, req.user!.isAdmin)) {
      throw new AppError(403, 'Only the host or an admin can send a reminder');
    }
    if (meet.phase !== 'voting') throw new AppError(400, 'Reminders can only be sent during the voting phase');
    if (!isSmtpConfigured()) throw new AppError(400, 'This circle cannot send email yet');
    if (meet.manualReminderAt && Date.now() - Date.parse(meet.manualReminderAt) < PAUSE_MS) {
      throw new AppError(429, 'A reminder was sent less than an hour ago');
    }
    // Whoever sends it knows already
    const pending = getPendingVoters(meet).filter(p => p.userId !== req.user!.id);
    if (pending.length === 0) throw new AppError(400, 'Everyone else has voted');

    const setSentAt = (manualReminderAt: string | null) =>
      db.update(schema.meets).set({ manualReminderAt }).where(eq(schema.meets.id, meet.id)).run();
    // Before sending, so that a second press finds it
    setSentAt(new Date().toISOString());
    const result = await sendReminders(meet, pending);
    if (result.sent === 0) {
      setSentAt(meet.manualReminderAt);
      throw new AppError(502, 'The reminder could not be sent. Try again later, or check the mail server.');
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});
