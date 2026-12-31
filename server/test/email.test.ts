import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

// A configured mail server whose answers the tests decide
const mail = vi.hoisted(() => {
  process.env.SMTP_HOST = 'smtp.test.invalid';
  process.env.APP_TIMEZONE = 'Europe/Amsterdam';
  return {
    fail: false,
    sent: [] as { to: string; subject: string; html: string }[],
  };
});

vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (message: { to: string; subject: string; html: string }) => {
        if (mail.fail) throw new Error('connect ECONNREFUSED');
        mail.sent.push(message);
        return { message: '{}' };
      },
    }),
  },
}));

let app: App;
let admin: string;
let dutch: string;

/** Waits for the emails that a request sends without awaiting them. */
const settle = () => new Promise(resolve => setImmediate(resolve));

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
  // With the mail server down the invite link comes back in the response
  mail.fail = true;
  dutch = (await createMember(app, admin, 'jan')).token;
  await call(app, 'patch', '/api/auth/locale', dutch).send({ locale: 'nl' });
});

beforeEach(() => {
  mail.fail = false;
  mail.sent.length = 0;
});

describe('invitation email', () => {
  it('is sent without exposing the link', async () => {
    const res = await call(app, 'post', '/api/invitations', admin).send({ email: 'new@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.inviteUrl).toBeUndefined();
    expect(mail.sent.map(m => m.to)).toEqual(['new@example.com']);
  });

  it('falls back to the link when the mail server refuses', async () => {
    mail.fail = true;
    const res = await call(app, 'post', '/api/invitations', admin).send({ email: 'other@example.com' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ emailFailed: true, inviteUrl: expect.stringContaining('/join/') });

    const token = (res.body.inviteUrl as string).split('/').pop();
    expect((await call(app, 'get', `/api/auth/invitation/${token}`)).status).toBe(200);
  });
});

describe('meet emails', () => {
  it('are worded and dated for each reader', async () => {
    const books = await Promise.all(['One', 'Two'].map(async title =>
      (await call(app, 'post', '/api/books', admin).send({ title, author: 'Someone' })).body.id as string));
    const url = `/api/meets/${(await call(app, 'post', '/api/meets', admin).send({})).body.id}`;
    for (const bookId of books) await call(app, 'post', `${url}/candidates`, admin).send({ bookId });

    expect((await call(app, 'post', `${url}/phase`, admin).send({ phase: 'voting' })).status).toBe(200);
    await settle();
    const voting = mail.sent.find(m => m.to === 'jan@example.com')!;
    expect(voting.subject).toBe('Stemmen geopend: de bijeenkomst bij admin');
    expect(voting.html).not.toContain('Meet hosted by');
    expect(mail.sent.find(m => m.to === 'admin@example.com')!.subject).toBe('Voting is open: the meet hosted by admin');

    mail.sent.length = 0;
    await call(app, 'post', `${url}/votes/reveal`, admin);
    await call(app, 'post', `${url}/candidates/select`, admin).send({ bookId: books[0] });
    await call(app, 'put', url, admin).send({ selectedDate: '2027-03-06T18:30:00.000Z' });
    expect((await call(app, 'post', `${url}/phase`, admin).send({ phase: 'reading' })).status).toBe(200);
    await settle();

    const selected = mail.sent.find(m => m.to === 'jan@example.com')!;
    expect(selected.html).toContain('zaterdag 6 maart 2027 om 19:30 CET');
    expect(selected.html).not.toContain('2027-03-06T');
    expect(mail.sent.find(m => m.to === 'admin@example.com')!.html).toContain('Saturday, 6 March 2027 at 19:30 CET');
  });
});
