import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqlite } from '../src/db';
import { initializeDatabase } from '../src/db/init';
import { sendDueReminders } from '../src/services/reminders';
import { saveGeneralSettings, getGeneralSettings } from '../src/services/settings';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

const mail = vi.hoisted(() => ({ fail: false, sent: [] as { to: string; subject: string; html: string }[] }));
vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (message: (typeof mail.sent)[number]) => {
        if (mail.fail) throw new Error('connect ECONNREFUSED');
        mail.sent.push(message);
        return { message: '{}' };
      },
    }),
  },
}));

const DAY = 24 * 60 * 60 * 1000;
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
  books = await Promise.all(['A', 'B'].map(async title =>
    (await call(app, 'post', '/api/books', admin).send({ title, author: 'X' })).body.id as string));
});
beforeEach(() => {
  process.env.SMTP_HOST = 'smtp.test.invalid';
  mail.fail = false;
  sqlite.exec('DELETE FROM meets');
});
afterEach(() => { process.env.SMTP_HOST = ''; });

/** A meet that is being voted on, with two books and two dates. */
async function votingMeet() {
  const url = `/api/meets/${(await call(app, 'post', '/api/meets', host).send({})).body.id}`;
  for (const bookId of books) await call(app, 'post', `${url}/candidates`, host).send({ bookId });
  for (const dateTime of ['2099-01-01T19:00Z', '2099-01-02T19:00Z']) await call(app, 'post', `${url}/date-options`, host).send({ dateTime });
  expect((await call(app, 'post', `${url}/phase`, host).send({ phase: 'voting' })).status).toBe(200);
  await new Promise(resolve => setImmediate(resolve));
  mail.sent.length = 0;
  const get = async (token = host) => (await call(app, 'get', url, token)).body;
  const meet = await get();
  return {
    url,
    get,
    vote: (token: string) => call(app, 'post', `${url}/votes`, token).send({ votes: [{ candidateId: meet.candidates[0].id, points: 15 }] }),
    dates: (token: string, availability: string) => call(app, 'put', `${url}/date-votes`, token)
      .send({ votes: meet.dateOptions.map((o: { id: string }) => ({ dateOptionId: o.id, availability })) }),
    remind: (token = host) => call(app, 'post', `${url}/reminders`, token),
  };
}
const recipients = () => mail.sent.map(m => m.to).sort();
const inDays = (days: number) => new Date(Date.now() + days * DAY);

describe('who still has to vote', () => {
  it('counts points and dates apart', async () => {
    const meet = await votingMeet();
    await meet.vote(member);
    await meet.dates(host, 'maybe');
    await meet.dates(admin, 'no_response');
    const { reminders } = await meet.get();
    expect(Object.fromEntries(reminders.pending.map((p: { username: string; tasks: string[] }) => [p.username, p.tasks])))
      .toEqual({ admin: ['books', 'dates'], host: ['books'], member: ['dates'] });
    const list = (await call(app, 'get', '/api/meets', member)).body;
    expect(list[0].todo).toEqual(['dates']);
  });
});

describe('the automatic reminder', () => {
  it('goes out once, after three days, to whoever has not finished', async () => {
    const meet = await votingMeet();
    await meet.vote(member);
    await meet.dates(member, 'available');
    await meet.vote(host);
    expect(Date.parse((await meet.get()).reminders.automaticAt)).toBeGreaterThan(inDays(2.9).getTime());

    await sendDueReminders(inDays(2.9));
    expect(mail.sent).toEqual([]);
    await sendDueReminders(inDays(3.1));
    expect(recipients()).toEqual(['admin@example.com', 'host@example.com']);
    const toHost = mail.sent.find(m => m.to === 'host@example.com')!;
    expect(toHost.html).toContain('which dates suit you');
    expect(toHost.html).not.toContain('share out your points');

    await sendDueReminders(inDays(9));
    expect(mail.sent).toHaveLength(2);
    expect((await meet.get()).reminders).toMatchObject({ automaticAt: null, lastSentAt: expect.any(String) });
  });

  it('tries again when the mail server was down', async () => {
    await votingMeet();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mail.fail = true;
    await sendDueReminders(inDays(4));
    mail.fail = false;
    await sendDueReminders(inDays(4));
    expect(mail.sent).toHaveLength(3);
    vi.restoreAllMocks();
  });

  it('can be switched off, or wait another number of days', async () => {
    const meet = await votingMeet();
    const settings = getGeneralSettings();
    saveGeneralSettings({ ...settings, remindersEnabled: false });
    await sendDueReminders(inDays(30));
    expect((await meet.get()).reminders.automaticAt).toBeNull();
    saveGeneralSettings({ ...settings, reminderDays: 7 });
    await sendDueReminders(inDays(6));
    expect(mail.sent).toEqual([]);
    await sendDueReminders(inDays(8));
    expect(mail.sent).toHaveLength(3);
    saveGeneralSettings(settings);
  });

  it('counts anew after the voting is reset', async () => {
    const meet = await votingMeet();
    await sendDueReminders(inDays(4));
    await call(app, 'post', `${meet.url}/votes/reveal`, host);
    await call(app, 'post', `${meet.url}/votes/reset`, host);
    expect((await meet.get()).reminders).toMatchObject({ automaticAt: expect.any(String), lastSentAt: null });
  });

  it('does not go straight out for a vote that was open before the upgrade', async () => {
    const meet = await votingMeet();
    sqlite.exec(`UPDATE meets SET voting_started_at = NULL, updated_at = '2020-01-01T00:00:00.000Z'`);
    initializeDatabase(sqlite);
    await sendDueReminders();
    expect(mail.sent).toEqual([]);
    expect((await meet.get()).reminders.automaticAt).toEqual(expect.any(String));
  });
});

describe('a reminder by the host', () => {
  it('reaches everyone who has not finished, except the host, and pauses for an hour', async () => {
    const meet = await votingMeet();
    expect((await meet.remind(member)).status).toBe(403);
    expect((await meet.remind()).body).toEqual({ sent: 2, failed: 0 });
    expect(recipients()).toEqual(['admin@example.com', 'member@example.com']);
    expect((await meet.remind()).status).toBe(429);
    expect(mail.sent).toHaveLength(2);
  });

  it('is refused without a mail server, without anyone to remind, and outside voting', async () => {
    const meet = await votingMeet();
    process.env.SMTP_HOST = '';
    expect((await meet.remind()).status).toBe(400);
    process.env.SMTP_HOST = 'smtp.test.invalid';
    for (const token of [member, admin]) {
      await meet.vote(token);
      await meet.dates(token, 'available');
    }
    expect((await meet.remind()).status).toBe(400);
    await call(app, 'post', `${meet.url}/phase`, host).send({ phase: 'draft' });
    expect((await meet.remind()).status).toBe(400);
    expect((await meet.get()).reminders).toBeNull();
  });

  it('can be tried again when nothing was sent', async () => {
    const meet = await votingMeet();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mail.fail = true;
    expect((await meet.remind()).status).toBe(502);
    mail.fail = false;
    expect((await meet.remind()).status).toBe(200);
    vi.restoreAllMocks();
  });
});
