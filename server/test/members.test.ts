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
    expect(res.body).toEqual({ imported: 1, errors: [] });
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
