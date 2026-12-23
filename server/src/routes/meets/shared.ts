import { eq } from 'drizzle-orm';
import { db, schema } from '../../db';
import { AppError } from '../../middleware/error';

export function isHostOrAdmin(meet: { hostId: string }, userId: string, isAdmin: boolean): boolean {
  return meet.hostId === userId || isAdmin;
}

// Request bodies are untyped JSON: anything but text, null or nothing is a client error
export function optionalText(value: unknown, name: string, maxLength: number): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') throw new AppError(400, `${name} must be text`);
  if (value.length > maxLength) throw new AppError(400, `${name} must be under ${maxLength} characters`);
  return value;
}

export function getMeetLabel(hostUsername: string, selectedBookTitle: string | null): string {
  return selectedBookTitle
    ? `${selectedBookTitle} at ${hostUsername}`
    : `Draft Meet by ${hostUsername}`;
}

// Book ids of the candidates sharing the highest point total
export function getTopCandidateBookIds(meetId: string): string[] {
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
