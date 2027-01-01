import type { ImportTop5Row, MeetResponse } from '@readingcircle/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let admin: string;
let member: { id: string; token: string };
let meets: MeetResponse[];
let unread: string;

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
  member = await createMember(app, admin, 'sanne');
  await call(app, 'post', '/api/meets/import', admin).send({ meets: [
    { hostId: member.id, book: 'Emma', author: 'Jane Austen', date: '2019-01-01T19:00:00.000Z' },
    { hostId: member.id, book: 'Stoner', author: 'John Williams', date: '2020-01-01T19:00:00.000Z' },
  ] });
  unread = (await call(app, 'post', '/api/books', admin).send({ title: 'Unread', author: 'X' })).body.id;
  meets = ((await call(app, 'get', '/api/meets', admin)).body as MeetResponse[]).sort((a, b) => a.selectedDate!.localeCompare(b.selectedDate!));
});

const importTop5 = async (lists: (ImportTop5Row | null)[], replace?: boolean) => (await call(app, 'post', '/api/meets/top5/import', admin).send({ lists, replace })).body;
const ranking = async () => ((await call(app, 'get', '/api/meets/top5/aggregate', admin)).body as { bookTitle: string; totalPoints: number }[]).map(r => [r.bookTitle, r.totalPoints]);
const books = () => meets.map(m => m.selectedBookId!) as [string, string];

describe('importing past Top 5 lists', () => {
  it('counts each member with the list for their latest meet, whatever the order of the import', async () => {
    const [emma, stoner] = books();
    expect(await importTop5([
      { meetId: meets[1]!.id, userId: member.id, entries: [{ bookId: stoner, rank: 1 }, { bookId: emma, rank: 2 }] },
      { meetId: meets[0]!.id, userId: member.id, entries: [{ bookId: emma, rank: 1 }] },
      { meetId: meets[0]!.id, member: 'Piet', formerMember: true, entries: [{ bookId: emma, rank: 3 }] },
      { meetId: meets[1]!.id, member: 'piet', formerMember: true, entries: [{ bookId: emma, rank: 1 }] },
    ])).toEqual({ imported: 4, membersAdded: 1, errors: [] });
    expect(await ranking()).toEqual([['Emma', 9], ['Stoner', 5]]);
  });

  it('leaves a list that is there alone, unless asked to replace it', async () => {
    const [emma, stoner] = books();
    const list = { meetId: meets[1]!.id, userId: member.id, entries: [{ bookId: emma, rank: 1 }] };
    expect((await importTop5([list])).errors).toEqual([{ row: 1, error: 'already there' }]);
    expect((await importTop5([list, { ...list, entries: [{ bookId: stoner, rank: 1 }] }], true))).toEqual({
      imported: 1, membersAdded: 0, errors: [{ row: 2, error: 'This member has two lists for the same meet' }],
    });
    expect(await ranking()).toEqual([['Emma', 10]]);
  });

  it('refuses odd lists one by one, and leaves nobody behind', async () => {
    const [emma] = books();
    const meetId = meets[0]!.id;
    const result = await importTop5([
      null,
      { meetId, member: 'Nobody', entries: [{ bookId: emma, rank: 1 }] },
      { meetId, member: 'New', formerMember: true, entries: [{ bookId: unread, rank: 1 }] },
      { meetId, member: 'New', formerMember: true, entries: [{ bookId: emma, rank: 6 }] },
      { meetId, member: 'New', formerMember: true, entries: [{ bookId: emma, rank: 1 }, { bookId: emma, rank: 2 }] },
      { meetId: 'x', member: 'New', formerMember: true, entries: [{ bookId: emma, rank: 1 }] },
      { meetId, member: 'New', formerMember: true, entries: [] },
    ]);
    expect(result).toMatchObject({ imported: 0, membersAdded: 0 });
    expect(result.errors).toHaveLength(7);
  });

  it('is for admins', async () => {
    expect((await call(app, 'post', '/api/meets/top5/import', member.token).send({ lists: [] })).status).toBe(403);
  });
});
