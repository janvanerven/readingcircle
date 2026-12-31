import type { ImportMeetRow, MeetResponse } from '@readingcircle/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createMember, login, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let admin: string;
let hostId: string;

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
  hostId = (await createMember(app, admin, 'host')).id;
  await call(app, 'post', '/api/books', admin).send({ title: 'Emma', author: 'Jane Austen' });
});

const importMeets = async (...meets: (ImportMeetRow | null)[]) => (await call(app, 'post', '/api/meets/import', admin).send({ meets })).body;
const meets = async () => (await call(app, 'get', '/api/meets', admin)).body as MeetResponse[];

describe('importing past meets', () => {
  it('keeps the date and place, and sees the same meet again', async () => {
    const row = { hostId, book: 'emma', date: '2019-03-02T19:00:00.000Z', location: 'At home' };
    expect(await importMeets(row)).toEqual({ imported: 1, booksAdded: 0, hostsAdded: 0, errors: [] });
    expect((await meets())[0]).toMatchObject({ phase: 'completed', selectedDate: row.date, location: 'At home', selectedBookTitle: 'Emma' });
    expect((await importMeets(row)).errors).toEqual([{ row: 1, error: 'already imported' }]);
    // Read again years later
    expect((await importMeets({ ...row, date: '2024-03-02T19:00:00.000Z' })).imported).toBe(1);
  });

  it('adds a book it does not know, once, when it has the author', async () => {
    const result = await importMeets(
      { host: 'Host', book: 'Stoner', author: 'John Williams', date: '2020-01-01' },
      { host: 'admin', book: 'stoner', author: 'john williams', date: '2021-01-01' },
      { host: 'host', book: 'Unknown', date: '2021-02-01' },
      // Same title by someone else is another book
      { host: 'host', book: 'Emma', author: 'Alexander McCall Smith', date: '2021-03-01' },
    );
    expect(result).toMatchObject({ imported: 3, booksAdded: 2, errors: [{ row: 3, error: expect.stringContaining('Add the author') }] });
  });

  it('keeps someone who left as a former member, who cannot log in', async () => {
    expect((await importMeets({ host: 'Piet', book: 'Emma', date: '2015-01-01' })).errors[0].error).toBe('Host not found: Piet');
    expect(await importMeets(
      { host: 'Piet', formerHost: true, book: 'Emma', date: '2015-01-01' },
      { host: 'Piet', formerHost: true, book: 'Emma', date: '2016-01-01' },
    )).toMatchObject({ imported: 2, hostsAdded: 1 });
    const active = (await call(app, 'get', '/api/users', admin)).body as { username: string }[];
    expect(active.map(u => u.username)).not.toContain('Piet');
    expect((await login(app, 'Piet', '!')).status).toBe(401);

    // The name is theirs until someone claims it
    const host = async () => (await call(app, 'get', '/api/meets', admin)).body.find((m: { hostUsername: string }) => m.hostUsername.startsWith('Piet')).hostUsername;
    expect(await host()).toBe('Piet');
    await createMember(app, admin, 'Piet');
    expect(await host()).toBe('Piet (removed)');
  });

  it('refuses odd rows one by one', async () => {
    const result = await importMeets(
      null,
      { hostId, book: 'Emma', date: 'spring' },
      { hostId, book: 'Emma', date: '2099-01-01' },
      { hostId: 'nobody', book: 'Emma' },
      { host: 'P<b>', formerHost: true, book: 'New', author: 'Y' },
      { hostId, sequence: 'x', book: 'Emma' },
    );
    expect(result.imported).toBe(0);
    expect(result.errors.map((e: { row: number }) => e.row)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(((await call(app, 'get', '/api/books', admin)).body as { title: string }[]).map(b => b.title)).not.toContain('New');
  });
});
