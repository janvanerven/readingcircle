import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as email from '../src/services/email';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let admin: string;
let host: string;
let member: string;
let books: string[];

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
  host = (await createMember(app, admin, 'host')).token;
  member = (await createMember(app, admin, 'member')).token;
  await call(app, 'post', '/api/books/import', admin)
    .send({ books: ['A', 'B', 'C'].map(title => ({ title, author: 'X' })) });
  const list = (await call(app, 'get', '/api/books', admin)).body as { id: string; title: string }[];
  books = list.sort((a, b) => a.title.localeCompare(b.title)).map(b => b.id);
});

async function createMeet() {
  const id = (await call(app, 'post', '/api/meets', host).send({})).body.id as string;
  const url = `/api/meets/${id}`;
  return {
    url,
    get: async () => (await call(app, 'get', url, host)).body,
    phase: (phase: string) => call(app, 'post', `${url}/phase`, host).send({ phase }),
    addCandidate: async (bookId: string) =>
      (await call(app, 'post', `${url}/candidates`, host).send({ bookId })).body.id as string,
    addDate: async (dateTime: string) =>
      (await call(app, 'post', `${url}/date-options`, host).send({ dateTime })).body.id as string,
    select: (bookId: string) => call(app, 'post', `${url}/candidates/select`, host).send({ bookId }),
    resolveTie: (bookId: string) => call(app, 'post', `${url}/candidates/resolve-tie`, host).send({ bookId }),
    vote: (token: string, votes: { candidateId: string; points: number }[]) =>
      call(app, 'post', `${url}/votes`, token).send({ votes }),
    reveal: () => call(app, 'post', `${url}/votes/reveal`, host),
    reset: (token = host) => call(app, 'post', `${url}/votes/reset`, token),
  };
}

describe('starting the vote', () => {
  it('needs at least two candidates or two date options', async () => {
    const meet = await createMeet();
    expect((await meet.phase('voting')).status).toBe(400);
    await meet.addCandidate(books[0]!);
    await meet.addDate('2027-01-10T19:00');
    expect((await meet.phase('voting')).status).toBe(400);
    await meet.addCandidate(books[1]!);
    expect((await meet.phase('voting')).status).toBe(200);
  });

  it('can start with two date options and no candidates', async () => {
    const meet = await createMeet();
    await meet.addDate('2027-01-10T19:00');
    await meet.addDate('2027-01-11T19:00');
    expect((await meet.phase('voting')).status).toBe(200);
  });

  it('is only for the host or an admin', async () => {
    const meet = await createMeet();
    expect((await call(app, 'post', `${meet.url}/phase`, member).send({ phase: 'cancelled' })).status).toBe(403);
  });
});

describe('choosing a book', () => {
  it('cannot be done around the candidates', async () => {
    const meet = await createMeet();
    expect((await call(app, 'put', meet.url, host).send({ selectedBookId: books[0] })).status).toBe(400);
    expect((await meet.select(books[0]!)).status).toBe(400);
    await meet.addCandidate(books[0]!);
    expect((await meet.select(books[1]!)).status).toBe(400);
    expect((await meet.select(books[0]!)).status).toBe(200);
  });

  it('goes to a top scorer after the reveal, and votes are then closed', async () => {
    const meet = await createMeet();
    const a = await meet.addCandidate(books[0]!);
    const b = await meet.addCandidate(books[1]!);
    await meet.phase('voting');

    expect((await meet.vote(member, [{ candidateId: a, points: 3 }])).status).toBe(400);
    expect((await meet.vote(member, [{ candidateId: a, points: 10 }, { candidateId: b, points: 5 }])).status).toBe(200);
    expect((await meet.get()).candidates[0].points).toBeUndefined();
    expect((await meet.select(books[0]!)).status).toBe(400);

    expect((await meet.reveal()).status).toBe(200);
    expect((await meet.vote(host, [{ candidateId: b, points: 15 }])).status).toBe(400);
    expect((await meet.select(books[1]!)).status).toBe(400);
    expect((await meet.resolveTie(books[0]!)).body.error).toBe('There is no tie to resolve');
    expect((await meet.select(books[0]!)).status).toBe(200);
  });

  it('can break a real tie, but only among the tied books', async () => {
    const meet = await createMeet();
    const a = await meet.addCandidate(books[0]!);
    const b = await meet.addCandidate(books[1]!);
    await meet.addCandidate(books[2]!);
    await meet.phase('voting');
    await meet.vote(member, [{ candidateId: a, points: 15 }]);
    await meet.vote(host, [{ candidateId: b, points: 15 }]);
    expect((await meet.resolveTie(books[0]!)).status).toBe(400);
    await meet.reveal();
    expect((await meet.resolveTie(books[2]!)).status).toBe(400);
    expect((await meet.resolveTie(books[1]!)).status).toBe(200);
    expect((await meet.get()).selectedBookId).toBe(books[1]);
  });
});

describe('resetting the vote', () => {
  it('clears the votes and the chosen book, and voting is open and blind again', async () => {
    const meet = await createMeet();
    const a = await meet.addCandidate(books[0]!);
    const b = await meet.addCandidate(books[1]!);
    const dateId = await meet.addDate('2027-01-10T19:00');
    await meet.phase('voting');
    await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId });
    await meet.vote(host, [{ candidateId: a, points: 15 }]);
    await meet.reveal();
    await meet.select(books[0]!);

    expect((await meet.reset(member)).status).toBe(403);
    expect((await meet.reset()).status).toBe(200);
    const after = await meet.get();
    expect(after).toMatchObject({
      phase: 'voting', votingPointsRevealed: false, selectedBookId: null, myVotes: [], selectedDate: '2027-01-10T19:00',
    });
    expect(after.candidates).toHaveLength(2);
    expect(after.candidates[0].points).toBeUndefined();
    expect(after.voteStatus.some((v: { hasVoted: boolean }) => v.hasVoted)).toBe(false);

    expect((await meet.vote(member, [{ candidateId: b, points: 15 }])).status).toBe(200);
    await meet.reveal();
    expect((await meet.select(books[1]!)).status).toBe(200);
  });

  it('is only possible between the reveal and the reading phase', async () => {
    const meet = await createMeet();
    const a = await meet.addCandidate(books[0]!);
    await meet.addCandidate(books[1]!);
    const dateId = await meet.addDate('2027-01-10T19:00');
    expect((await meet.reset()).status).toBe(400);
    await meet.phase('voting');
    await meet.vote(host, [{ candidateId: a, points: 15 }]);
    expect((await meet.reset()).status).toBe(400);
    expect((await meet.get()).myVotes).toHaveLength(1);

    await meet.reveal();
    await meet.select(books[0]!);
    await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId });
    expect((await meet.phase('reading')).status).toBe(200);
    expect((await meet.reset()).status).toBe(400);
  });
});

describe('back to draft', () => {
  it('discards the point votes', async () => {
    const meet = await createMeet();
    const a = await meet.addCandidate(books[0]!);
    await meet.addCandidate(books[1]!);
    await meet.phase('voting');
    await meet.vote(host, [{ candidateId: a, points: 15 }]);
    expect((await meet.get()).myVotes).toHaveLength(1);

    expect((await meet.phase('draft')).status).toBe(200);
    expect(await meet.get()).toMatchObject({ phase: 'draft', myVotes: [] });
  });

  it('does not announce the vote a second time', async () => {
    const send = vi.spyOn(email, 'sendVotingOpenedEmail').mockResolvedValue();
    const meet = await createMeet();
    await meet.addCandidate(books[0]!);
    await meet.addCandidate(books[1]!);
    await meet.phase('voting');
    expect(send).toHaveBeenCalled();

    send.mockClear();
    await meet.phase('draft');
    expect((await meet.phase('voting')).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
    send.mockRestore();
  });

  it('is not possible once scores are revealed', async () => {
    const meet = await createMeet();
    await meet.addCandidate(books[0]!);
    await meet.addCandidate(books[1]!);
    await meet.phase('voting');
    await meet.reveal();
    expect((await meet.phase('draft')).status).toBe(400);
  });
});

describe('completed meets', () => {
  it('keep their host, date, book and phase', async () => {
    const meet = await createMeet();
    await meet.addCandidate(books[0]!);
    const dateId = await meet.addDate('2027-02-01T19:00');
    await meet.select(books[0]!);
    expect((await meet.phase('reading')).status).toBe(400);
    await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId });
    expect((await meet.phase('reading')).status).toBe(200);
    expect((await meet.phase('completed')).status).toBe(200);

    expect((await call(app, 'put', meet.url, admin).send({ selectedDate: '2027-03-01' })).status).toBe(400);
    expect((await call(app, 'put', meet.url, admin).send({ hostId: 'someone-else' })).status).toBe(400);
    expect((await call(app, 'put', meet.url, admin).send({ selectedBookId: books[1] })).status).toBe(400);
    expect((await meet.select(books[0]!)).status).toBe(400);
    expect((await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId })).status).toBe(400);
    expect((await meet.phase('cancelled')).status).toBe(400);
    expect((await call(app, 'delete', meet.url, admin)).status).toBe(400);
  });

  it.each(['completed', 'cancelled'])('are read-only once %s', async (phase) => {
    const meet = await createMeet();
    const candidateId = await meet.addCandidate(books[0]!);
    const dateId = await meet.addDate('2027-02-01T19:00');
    if (phase === 'completed') {
      await meet.select(books[0]!);
      await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId });
      await meet.phase('reading');
    }
    expect((await meet.phase(phase)).status).toBe(200);

    for (const change of [{ location: 'Elsewhere' }, { description: 'New' }]) {
      const res = await call(app, 'put', meet.url, admin).send(change);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe(`A ${phase} meet can no longer be edited`);
    }
    expect((await call(app, 'post', `${meet.url}/candidates`, host).send({ bookId: books[1] })).status).toBe(400);
    expect((await call(app, 'delete', `${meet.url}/candidates/${candidateId}`, host)).status).toBe(400);
    expect((await call(app, 'post', `${meet.url}/date-options`, host).send({ dateTime: '2027-03-01T19:00' })).status).toBe(400);
    expect((await call(app, 'delete', `${meet.url}/date-options/${dateId}`, host)).status).toBe(400);
  });
});

describe('dates', () => {
  it('drops the chosen date when its option is removed', async () => {
    const meet = await createMeet();
    const dateId = await meet.addDate('2027-04-01T19:00');
    await call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: dateId });
    expect((await meet.get()).selectedDate).toBe('2027-04-01T19:00');

    expect((await call(app, 'delete', `${meet.url}/date-options/${dateId}`, host)).status).toBe(200);
    expect(await meet.get()).toMatchObject({ selectedDate: null, dateOptions: [] });
  });

  it('accepts only ISO dates as options', async () => {
    const meet = await createMeet();
    const res = await call(app, 'post', `${meet.url}/date-options`, host).send({ dateTime: 'March 7, 2027' });
    expect(res.status).toBe(400);
  });
});

describe('an imported meet', () => {
  it('can be given the date it lacks, once', async () => {
    const imported = await call(app, 'post', '/api/meets/import', admin)
      .send({ meets: [{ sequence: '900', host: 'host', book: 'A' }] });
    expect(imported.body.imported).toBe(1);
    const list = (await call(app, 'get', '/api/meets', admin)).body as { id: string; phase: string; selectedDate: string | null }[];
    const meet = list.find(m => m.phase === 'completed' && !m.selectedDate)!;
    const edit = (token: string, body: object) => call(app, 'put', `/api/meets/${meet.id}`, token).send(body);

    expect((await edit(member, { selectedDate: '2019-05-01T19:00' })).status).toBe(403);
    expect((await edit(host, { selectedDate: '2019-05-01T19:00', location: 'Somewhere' })).status).toBe(400);
    expect((await edit(host, { selectedDate: 'last spring' })).status).toBe(400);
    expect((await edit(host, { selectedDate: '2019-05-01T19:00' })).status).toBe(200);
    expect((await call(app, 'get', `/api/meets/${meet.id}`, admin)).body.selectedDate).toBe('2019-05-01T19:00');
    // With a date it is as closed as any other completed meet
    expect((await edit(admin, { selectedDate: '2019-06-01T19:00' })).status).toBe(400);
  });
});

describe('malformed requests', () => {
  it('are refused instead of crashing', async () => {
    const meet = await createMeet();
    const candidateId = await meet.addCandidate(books[0]!);
    const requests = [
      call(app, 'post', '/api/meets', host).send({ location: { a: 1 } }),
      call(app, 'put', meet.url, host).send({ description: 5 }),
      call(app, 'put', meet.url, host).send({ hostId: ['x'] }),
      call(app, 'post', `${meet.url}/candidates`, host).send({ bookId: { a: 1 } }),
      call(app, 'post', `${meet.url}/candidates`, host).send({ bookId: books[1], motivation: 5 }),
      call(app, 'post', `${meet.url}/date-options/select`, host).send({ dateOptionId: ['x'] }),
    ];
    for (const res of await Promise.all(requests)) expect(res.status).toBe(400);

    // No body at all
    const empty = [
      call(app, 'post', '/api/meets/import', admin),
      call(app, 'post', '/api/books/import', admin),
      call(app, 'post', '/api/books', host),
      call(app, 'post', `${meet.url}/phase`, host),
      call(app, 'post', `${meet.url}/candidates`, host),
      call(app, 'post', `${meet.url}/date-options`, host),
      call(app, 'post', `/api/books/${books[0]}/comments`, host),
      call(app, 'post', '/api/auth/login'),
    ];
    for (const res of await Promise.all(empty)) expect(res.status).toBe(400);
    expect((await call(app, 'post', `${meet.url}/phase`, host).send({ phase: 'paused' })).body.error).toBe('Invalid phase');
    expect((await call(app, 'put', meet.url, host)).status).toBe(200);

    await meet.addCandidate(books[1]!);
    await meet.phase('voting');
    const points = (value: unknown) => call(app, 'post', `${meet.url}/votes`, host).send({ votes: [{ candidateId, points: value }] });
    for (const value of [-1, 1.5, '15', null]) {
      expect((await points(value)).body.error).toBe('Each vote must have a non-negative integer for points');
    }
    expect((await call(app, 'post', `${meet.url}/votes`, host).send({})).body.error).toBe('votes array is required');
    expect((await call(app, 'post', `${meet.url}/votes`, host).send({ votes: [null] })).status).toBe(400);
    expect((await call(app, 'put', `${meet.url}/date-votes`, host).send({ votes: [null] })).status).toBe(400);
    expect((await meet.vote(host, [{ candidateId, points: 15 }])).status).toBe(200);
  });
});

describe('top 5', () => {
  async function readingMeet(bookId: string) {
    const meet = await createMeet();
    await meet.addCandidate(bookId);
    await meet.select(bookId);
    await call(app, 'put', meet.url, host).send({ selectedDate: '2027-05-01T19:00' });
    expect((await meet.phase('reading')).status).toBe(200);
    return meet;
  }
  const top5 = (meet: { url: string }, bookId: string) =>
    call(app, 'post', `${meet.url}/top5`, member).send({ entries: [{ bookId, rank: 1 }] });

  it('leaves out lists handed in for a meet that was cancelled afterwards', async () => {
    const kept = await readingMeet(books[0]!);
    expect((await top5(kept, books[0]!)).status).toBe(200);
    const cancelled = await readingMeet(books[1]!);
    expect((await top5(cancelled, books[1]!)).status).toBe(200);

    // The later list replaces the earlier one of the same member
    let ranking = (await call(app, 'get', '/api/meets/top5/aggregate', member)).body as { bookId: string }[];
    expect(ranking.map(r => r.bookId)).toEqual([books[1]]);

    await cancelled.phase('cancelled');
    ranking = (await call(app, 'get', '/api/meets/top5/aggregate', member)).body;
    expect(ranking.map(r => r.bookId)).toEqual([books[0]]);
    const latest = (await call(app, 'get', '/api/meets/top5/latest', member)).body;
    expect(latest).toMatchObject({ meetId: kept.url.split('/').pop(), hostUsername: 'host' });
  });

  it('counts every member once, with their latest list', async () => {
    const first = await readingMeet(books[0]!);
    const second = await readingMeet(books[1]!);
    const list = (meet: { url: string }, token: string, ids: string[]) =>
      call(app, 'post', `${meet.url}/top5`, token).send({ entries: ids.map((bookId, i) => ({ bookId, rank: i + 1 })) });
    expect((await list(first, member, [books[0]!, books[1]!])).status).toBe(200);
    expect((await list(first, host, [books[0]!])).status).toBe(200);
    expect((await list(second, member, [books[1]!, books[0]!])).status).toBe(200);

    const ranking = (await call(app, 'get', '/api/meets/top5/aggregate', member)).body;
    expect(ranking.map((r: { bookId: string; totalPoints: number; appearances: number }) =>
      [r.bookId, r.totalPoints, r.appearances])).toEqual([[books[0], 9, 2], [books[1], 5, 1]]);
  });

  it('keeps a ranked book from being deleted, even when its own meet is gone', async () => {
    // A book no other test has used as a candidate
    const bookId = (await call(app, 'post', '/api/books', admin).send({ title: 'D', author: 'X' })).body.id as string;
    const other = await readingMeet(books[0]!);
    const own = await readingMeet(bookId);
    expect((await top5(other, bookId)).status).toBe(200);
    await own.phase('cancelled');
    expect((await call(app, 'delete', own.url, host)).status).toBe(200);

    const res = await call(app, 'delete', `/api/books/${bookId}`, admin);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Top 5/);
  });
});
