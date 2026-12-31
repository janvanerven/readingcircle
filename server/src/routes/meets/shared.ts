import { eq } from 'drizzle-orm';
import { db, schema } from '../../db';

export function isHostOrAdmin(meet: { hostId: string }, userId: string, isAdmin: boolean): boolean {
  return meet.hostId === userId || isAdmin;
}

export function getMeetLabel(hostUsername: string, selectedBookTitle: string | null): string {
  return selectedBookTitle
    ? `${selectedBookTitle} at ${hostUsername}`
    : `Meet hosted by ${hostUsername}`;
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
