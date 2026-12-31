import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { PendingVoterResponse, SendReminderResponse, VotingRemindersResponse, VotingTask } from '@readingcircle/shared';
import { db, schema } from '../db';
import { isSmtpConfigured, sendVotingReminderEmail } from './email';
import { getGeneralSettings } from './settings';

type Meet = typeof schema.meets.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Members who can log in and take part. */
export function activeMembers() {
  return db.select({
    id: schema.users.id, username: schema.users.username, email: schema.users.email, locale: schema.users.locale,
  }).from(schema.users)
    .where(and(eq(schema.users.isTemporary, false), isNull(schema.users.disabledAt)))
    .all();
}

/** Who has not finished voting in this meet, and what is left for them to do. */
export function getPendingVoters(meet: Meet): PendingVoterResponse[] {
  if (meet.phase !== 'voting') return [];

  // Points can be given until the reveal; dates count until one is chosen
  const candidates = db.select({ id: schema.meetCandidates.id }).from(schema.meetCandidates)
    .where(eq(schema.meetCandidates.meetId, meet.id)).all();
  const booksOpen = candidates.length > 0 && !meet.votingPointsRevealed && !meet.selectedBookId;
  const dateOptionIds = db.select({ id: schema.meetDateOptions.id }).from(schema.meetDateOptions)
    .where(eq(schema.meetDateOptions.meetId, meet.id)).all().map(o => o.id);
  const datesOpen = dateOptionIds.length > 0 && !meet.selectedDate;
  if (!booksOpen && !datesOpen) return [];

  const gavePoints = new Set(db.select({ userId: schema.meetCandidateVotes.userId }).from(schema.meetCandidateVotes)
    .where(eq(schema.meetCandidateVotes.meetId, meet.id)).all().map(v => v.userId));
  const gaveDates = new Set(!datesOpen ? [] : db.select({ userId: schema.meetDateVotes.userId }).from(schema.meetDateVotes)
    .where(and(inArray(schema.meetDateVotes.dateOptionId, dateOptionIds), ne(schema.meetDateVotes.availability, 'no_response')))
    .all().map(v => v.userId));

  return activeMembers().flatMap(({ id, username }) => {
    const tasks: VotingTask[] = [];
    if (booksOpen && !gavePoints.has(id)) tasks.push('books');
    if (datesOpen && !gaveDates.has(id)) tasks.push('dates');
    return tasks.length > 0 ? [{ userId: id, username, tasks }] : [];
  });
}

/** When the automatic reminder is due: some days into the vote, and not right after one from the host. */
function automaticReminderAt(meet: Meet): Date | null {
  const { remindersEnabled, reminderDays } = getGeneralSettings();
  if (!remindersEnabled || meet.phase !== 'voting' || !meet.votingStartedAt || meet.autoReminderAt) return null;
  const planned = Date.parse(meet.votingStartedAt) + reminderDays * DAY_MS;
  const afterManual = meet.manualReminderAt ? Date.parse(meet.manualReminderAt) + DAY_MS : 0;
  return new Date(Math.max(planned, afterManual));
}

export function describeReminders(meet: Meet): VotingRemindersResponse | null {
  if (meet.phase !== 'voting') return null;
  const pending = getPendingVoters(meet);
  const lastSentAt = [meet.autoReminderAt, meet.manualReminderAt].filter(at => at !== null).sort().pop() ?? null;
  const automaticAt = isSmtpConfigured() && pending.length > 0 ? automaticReminderAt(meet)?.toISOString() ?? null : null;
  return { pending, automaticAt, lastSentAt };
}

/** Mails everyone in the list and says how that went. */
export async function sendReminders(meet: Meet, pending: PendingVoterResponse[]): Promise<SendReminderResponse> {
  const host = db.select({ username: schema.users.username }).from(schema.users).where(eq(schema.users.id, meet.hostId)).get();
  const members = new Map(activeMembers().map(m => [m.id, m]));
  const results = await Promise.allSettled(pending.map(async ({ userId, tasks }) => {
    const member = members.get(userId);
    if (!member?.email) throw new Error('This member has no email address');
    await sendVotingReminderEmail(member.email, host?.username ?? '', meet.id, tasks, member.locale);
  }));
  for (const result of results) {
    if (result.status === 'rejected') console.error('Failed to send a voting reminder:', result.reason);
  }
  const sent = results.filter(r => r.status === 'fulfilled').length;
  return { sent, failed: results.length - sent };
}

/** Sends the automatic reminders that are due. Each vote gets one. */
export async function sendDueReminders(now = new Date()): Promise<void> {
  if (!isSmtpConfigured()) return;
  const waiting = db.select().from(schema.meets)
    .where(and(eq(schema.meets.phase, 'voting'), isNull(schema.meets.autoReminderAt))).all();

  for (const meet of waiting) {
    const dueAt = automaticReminderAt(meet);
    if (!dueAt || dueAt > now) continue;
    const pending = getPendingVoters(meet);
    if (pending.length === 0) continue;

    // Written down before sending: a crash halfway must not mail everyone again
    const claimed = db.update(schema.meets).set({ autoReminderAt: now.toISOString() })
      .where(and(eq(schema.meets.id, meet.id), isNull(schema.meets.autoReminderAt))).run();
    if (claimed.changes === 0) continue;

    const { sent, failed } = await sendReminders(meet, pending);
    console.log(`Automatic voting reminder for meet ${meet.id}: ${sent} sent, ${failed} failed`);
    // The mail server took nothing at all: try again at the next check
    if (sent === 0) {
      db.update(schema.meets).set({ autoReminderAt: null })
        .where(and(eq(schema.meets.id, meet.id), sql`${schema.meets.autoReminderAt} = ${now.toISOString()}`)).run();
    }
  }
}

const CHECK_INTERVAL_MS = 15 * 60 * 1000;

/** Looks for due reminders now and every quarter of an hour. Returns how to stop. */
export function startReminders(): () => void {
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      await sendDueReminders();
    } catch (err) {
      console.error('Checking for voting reminders failed:', err);
    } finally {
      running = false;
    }
  };
  void check();
  const timer = setInterval(check, CHECK_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
