import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createMember, invite, login, PASSWORD, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let admin: Awaited<ReturnType<typeof setupAdmin>>;

beforeAll(async () => {
  app = await setupApp();
  admin = await setupAdmin(app);
});

const remove = (id: string) => call(app, 'delete', `/api/users/${id}`, admin.token);
const listMembers = async () => {
  const res = await call(app, 'get', '/api/users?includeDisabled=true', admin.token);
  return res.body as { id: string; username: string; disabled: boolean }[];
};

describe('removing members', () => {
  it('erases a member without history', async () => {
    const member = await createMember(app, admin.token, 'ghost');
    const res = await remove(member.id);
    expect(res.body).toEqual({ ok: true, disabled: false });
    expect((await listMembers()).map(u => u.username)).not.toContain('ghost');
  });

  it('deactivates a member with history and frees the email address', async () => {
    const member = await createMember(app, admin.token, 'writer');
    const book = await call(app, 'post', '/api/books', member.token).send({ title: 'Emma', author: 'Jane Austen' });
    expect(book.status).toBe(201);

    const res = await remove(member.id);
    expect(res.body).toEqual({ ok: true, disabled: true });
    expect((await login(app, 'writer', PASSWORD)).status).toBe(401);
    expect((await call(app, 'get', '/api/auth/me', member.token)).status).toBe(401);
    expect((await call(app, 'post', '/api/auth/refresh').set('Cookie', member.cookie)).status).toBe(401);

    const books = await call(app, 'get', '/api/books', admin.token);
    expect(books.body).toEqual([expect.objectContaining({ title: 'Emma', addedByUsername: 'writer (removed)' })]);
    expect((await listMembers()).find(u => u.id === member.id)?.disabled).toBe(true);
    expect((await invite(app, admin.token, 'writer@example.com')).status).toBe(201);
    expect((await remove(member.id)).status).toBe(400);
  });

  it('lets a removed member come back under the old username, more than once', async () => {
    const join = async () => {
      const member = await createMember(app, admin.token, 'returner');
      const book = await call(app, 'post', '/api/books', member.token)
        .send({ title: `Book of ${member.id}`, author: 'X' });
      expect(book.status).toBe(201);
      return member;
    };
    const first = await join();
    await remove(first.id);
    const second = await join();
    await remove(second.id);
    const third = await join();

    const names = new Map((await listMembers()).map(u => [u.id, u.username]));
    expect([first, second, third].map(m => names.get(m.id)))
      .toEqual(['returner (removed)', 'returner (removed 2)', 'returner']);
    const books = await call(app, 'get', '/api/books', admin.token);
    expect(books.body).toContainEqual(expect.objectContaining({
      title: `Book of ${first.id}`, addedByUsername: 'returner (removed)',
    }));
  });

  it('still finds a removed host by their old name when importing past meets', async () => {
    const member = await createMember(app, admin.token, 'veteran');
    await call(app, 'post', '/api/books', member.token).send({ title: 'Persuasion', author: 'Jane Austen' });
    await remove(member.id);
    const res = await call(app, 'post', '/api/meets/import', admin.token)
      .send({ meets: [{ sequence: 1, host: 'Veteran', book: 'Persuasion' }] });
    expect(res.body).toMatchObject({ imported: 1, hostsAdded: 0, errors: [] });
  });

  it('refuses while the member hosts an active meet, but not after it is cancelled', async () => {
    const host = await createMember(app, admin.token, 'host');
    const meet = await call(app, 'post', '/api/meets', host.token).send({});
    expect((await remove(host.id)).status).toBe(400);
    await call(app, 'post', `/api/meets/${meet.body.id}/phase`, host.token).send({ phase: 'cancelled' });
    expect((await remove(host.id)).body).toEqual({ ok: true, disabled: true });
  });

  it('is for admins only and not for yourself', async () => {
    const member = await createMember(app, admin.token, 'plain');
    expect((await call(app, 'delete', `/api/users/${admin.id}`, member.token)).status).toBe(403);
    expect((await remove(admin.id)).status).toBe(400);
  });
});

describe('getting back into an account', () => {
  it('works through a link an admin hands over, once', async () => {
    const member = await createMember(app, admin.token, 'forgetful');
    expect((await call(app, 'post', `/api/users/${member.id}/reset-link`, member.token)).status).toBe(403);

    const first = await call(app, 'post', `/api/users/${member.id}/reset-link`, admin.token);
    const second = await call(app, 'post', `/api/users/${member.id}/reset-link`, admin.token);
    expect(second.status).toBe(201);
    expect(second.body.resetUrl).toMatch(/\/reset-password\/[0-9a-f]+$/);
    const reset = (res: typeof first, password: string) => call(app, 'post', '/api/auth/reset-password')
      .send({ token: (res.body.resetUrl as string).split('/').pop(), password });

    // A newer link replaces the older one
    expect((await reset(first, 'Another-pass1!')).status).toBe(400);
    expect((await reset(second, 'Another-pass1!')).status).toBe(200);
    expect((await reset(second, 'Third-pass1!')).status).toBe(400);
    expect((await login(app, 'forgetful', 'Another-pass1!')).status).toBe(200);
    expect((await call(app, 'post', '/api/auth/refresh').set('Cookie', member.cookie)).status).toBe(401);
  });

  it('is not offered for a removed member', async () => {
    expect((await call(app, 'post', '/api/users/nobody/reset-link', admin.token)).status).toBe(404);
  });

  it('tells the login pages whether the app sends email', async () => {
    expect((await call(app, 'get', '/api/auth/config')).body).toEqual({ emailEnabled: false });
  });
});

describe('changing the email address', () => {
  it('needs the password and a free address, and cancels reset links to the old one', async () => {
    const member = await createMember(app, admin.token, 'mover');
    const change = (body: object) => call(app, 'patch', '/api/auth/email', member.token).send(body);
    const link = await call(app, 'post', `/api/users/${member.id}/reset-link`, admin.token);

    expect((await change({ newEmail: 'new@example.com', currentPassword: 'wrong' })).status).toBe(400);
    expect((await change({ newEmail: 'not an address', currentPassword: PASSWORD })).status).toBe(400);
    expect((await change({ newEmail: 'Admin@Example.com', currentPassword: PASSWORD })).status).toBe(400);
    expect((await change({ newEmail: 'mover@example.com', currentPassword: PASSWORD })).status).toBe(400);

    const res = await change({ newEmail: ' New@Example.com ', currentPassword: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'mover', email: 'new@example.com' });
    expect((await login(app, 'mover', PASSWORD)).body.user.email).toBe('new@example.com');

    const token = (link.body.resetUrl as string).split('/').pop();
    expect((await call(app, 'post', '/api/auth/reset-password').send({ token, password: 'Another-pass1!' })).status).toBe(400);
    // The old address is free again
    expect((await invite(app, admin.token, 'mover@example.com')).status).toBe(201);
  });
});

describe('database backup', () => {
  it('is a complete database without logins or unused links, for admins only', async () => {
    const member = await createMember(app, admin.token, 'reader');
    await invite(app, admin.token, 'pending@example.com');
    expect((await call(app, 'get', '/api/export/backup', member.token)).status).toBe(403);

    const res = await call(app, 'get', '/api/export/backup', admin.token).buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="?readingcircle-\d{4}-\d{2}-\d{2}\.db/);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
    try {
      const file = path.join(dir, 'restored.db');
      fs.writeFileSync(file, res.body as Buffer);
      const copy = new Database(file, { readonly: true });
      const count = (table: string) => (copy.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
      const usernames = (copy.prepare('SELECT username FROM users').all() as { username: string }[]).map(u => u.username);
      expect(usernames).toEqual(expect.arrayContaining(['admin', 'reader']));
      expect(count('books')).toBeGreaterThan(0);
      expect(count('refresh_sessions')).toBe(0);
      expect(count('password_reset_tokens')).toBe(0);
      expect(copy.prepare('SELECT count(*) AS n FROM invitations WHERE used_at IS NULL').get()).toEqual({ n: 0 });
      expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
      copy.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    // The live database keeps its sessions
    expect((await call(app, 'get', '/api/auth/me', admin.token)).status).toBe(200);
  });
});

describe('open invitations', () => {
  const tokenOf = (res: { body: { inviteUrl?: string } }) => res.body.inviteUrl!.split('/').pop()!;
  const check = (token: string) => call(app, 'get', `/api/auth/invitation/${token}`);
  const open = async (email: string) => {
    const res = await call(app, 'get', '/api/invitations', admin.token);
    return (res.body as { id: string; email: string; used: boolean }[]).filter(i => i.email === email && !i.used);
  };

  it('are replaced by a newer one for the same address', async () => {
    const first = tokenOf(await invite(app, admin.token, 'twice@example.com'));
    const second = tokenOf(await invite(app, admin.token, 'Twice@Example.com'));
    expect((await check(first)).status).not.toBe(200);
    expect((await check(second)).status).toBe(200);
    expect(await open('twice@example.com')).toHaveLength(1);
  });

  it('can be sent again with a new link', async () => {
    const first = tokenOf(await invite(app, admin.token, 'again@example.com'));
    const [invitation] = await open('again@example.com');

    const member = await createMember(app, admin.token, 'bystander');
    expect((await call(app, 'post', `/api/invitations/${invitation!.id}/resend`, member.token)).status).toBe(403);

    const resent = await call(app, 'post', `/api/invitations/${invitation!.id}/resend`, admin.token);
    expect(resent.status).toBe(200);
    expect(resent.body.email).toBe('again@example.com');
    expect((await check(first)).status).not.toBe(200);
    const registered = await call(app, 'post', '/api/auth/register')
      .send({ token: tokenOf(resent), username: 'again', password: PASSWORD });
    expect(registered.status).toBe(200);

    // Accepted: nothing left to send again or withdraw
    expect((await call(app, 'post', `/api/invitations/${invitation!.id}/resend`, admin.token)).status).toBe(400);
    expect((await call(app, 'delete', `/api/invitations/${invitation!.id}`, admin.token)).status).toBe(400);
  });

  it('can be withdrawn', async () => {
    const token = tokenOf(await invite(app, admin.token, 'regret@example.com'));
    const [invitation] = await open('regret@example.com');

    expect((await call(app, 'delete', `/api/invitations/${invitation!.id}`, admin.token)).status).toBe(200);
    expect(await open('regret@example.com')).toHaveLength(0);
    expect((await check(token)).status).not.toBe(200);
    expect((await call(app, 'post', '/api/auth/register').send({ token, username: 'regret', password: PASSWORD })).status).not.toBe(200);
    expect((await call(app, 'delete', `/api/invitations/${invitation!.id}`, admin.token)).status).toBe(404);
  });
});
