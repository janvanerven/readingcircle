import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedAdmin } from '../src/services/auth';
import { call, invite, login, PASSWORD, refreshCookie, setupApp, type App } from './helpers';

let app: App;
let token: string;
let cookie: string;

const refresh = (value: string) => call(app, 'post', '/api/auth/refresh').set('Cookie', value);
// Past the server's 10 second window for concurrent refreshes, without waiting for it
const skipGraceWindow = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 11_000);
};

beforeAll(async () => { app = await setupApp(); });
afterEach(() => { vi.useRealTimers(); });

describe('first login', () => {
  it('requires setup, then invalidates the token issued before it', async () => {
    const first = await login(app, 'admin', process.env.ADMIN_PASSWORD!);
    expect(first.status).toBe(200);
    expect(first.body.user.isTemporary).toBe(true);
    const oldToken = first.body.accessToken;

    const blocked = await call(app, 'get', '/api/books', oldToken);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('SETUP_REQUIRED');

    const setup = await call(app, 'post', '/api/auth/setup', oldToken)
      .send({ username: 'boss', password: PASSWORD, email: 'Boss@Example.com' });
    expect(setup.status).toBe(200);
    token = setup.body.accessToken;
    cookie = refreshCookie(setup);

    expect((await call(app, 'get', '/api/auth/me', oldToken)).status).toBe(401);
    const me = await call(app, 'get', '/api/auth/me', token);
    expect(me.body.user).toMatchObject({ username: 'boss', isAdmin: true, isTemporary: false });
  });

  it('does not seed a second admin after the first was renamed', async () => {
    await seedAdmin();
    const members = await call(app, 'get', '/api/users', token);
    expect(members.body).toHaveLength(1);
    expect(members.body[0].username).toBe('boss');
    expect((await login(app, 'admin', process.env.ADMIN_PASSWORD!)).status).toBe(401);
  });
});

describe('refresh sessions', () => {
  it('rotates the cookie, tolerates an immediate replay and revokes the family on a late one', async () => {
    const rotated = await refresh(cookie);
    expect(rotated.status).toBe(200);
    const next = refreshCookie(rotated);
    expect(next).not.toBe(cookie);

    // A second tab refreshing at the same moment gets the same new cookie
    const concurrent = await refresh(cookie);
    expect(concurrent.status).toBe(200);
    expect(refreshCookie(concurrent)).toBe(next);

    const again = await refresh(next);
    expect(again.status).toBe(200);
    const latest = refreshCookie(again);

    skipGraceWindow();
    expect((await refresh(cookie)).status).toBe(401);
    expect((await refresh(latest)).status).toBe(401);
  });

  it('cannot refresh after logout', async () => {
    const res = await login(app, 'boss', PASSWORD);
    const session = refreshCookie(res);
    expect((await call(app, 'post', '/api/auth/logout').set('Cookie', session)).status).toBe(200);
    expect((await refresh(session)).status).toBe(401);
  });

  it('rejects the access token as soon as its own session logs out', async () => {
    const one = await login(app, 'boss', PASSWORD);
    const two = await login(app, 'boss', PASSWORD);
    const me = (accessToken: string) => call(app, 'get', '/api/auth/me', accessToken);

    // Rotating within a session leaves the earlier access token usable
    expect((await refresh(refreshCookie(one))).status).toBe(200);
    expect((await me(one.body.accessToken)).status).toBe(200);

    await call(app, 'post', '/api/auth/logout').set('Cookie', refreshCookie(one));
    expect((await me(one.body.accessToken)).status).toBe(401);
    expect((await me(two.body.accessToken)).status).toBe(200);
  });

  it('rejects a missing or unknown cookie', async () => {
    expect((await call(app, 'post', '/api/auth/refresh')).status).toBe(401);
    expect((await refresh('refreshToken=nonsense')).status).toBe(401);
  });
});

describe('invitations', () => {
  // The replay above revoked the session the setup token belonged to
  beforeAll(async () => { token = (await login(app, 'boss', PASSWORD)).body.accessToken; });

  it('registers a member through the invite link, once', async () => {
    const invitation = await invite(app, token, 'Ann@Example.com');
    expect(invitation.status).toBe(201);
    const inviteToken = invitation.body.inviteUrl.split('/').pop();

    const info = await call(app, 'get', `/api/auth/invitation/${inviteToken}`);
    expect(info.body).toEqual({ email: 'ann@example.com', invitedByUsername: 'boss' });

    const body = { token: inviteToken, username: 'ann', password: PASSWORD };
    const registered = await call(app, 'post', '/api/auth/register').send(body);
    expect(registered.status).toBe(200);
    expect(registered.body.user).toMatchObject({ username: 'ann', isAdmin: false });
    expect((await call(app, 'post', '/api/auth/register').send({ ...body, username: 'ann2' })).status).toBe(400);
    expect((await invite(app, token, 'ann@example.com')).status).toBe(409);
  });
});

describe('malformed requests', () => {
  it('are refused instead of crashing', async () => {
    const requests = [
      call(app, 'post', '/api/auth/login').send({ username: 'admin', password: { a: 1 } }),
      call(app, 'post', '/api/auth/login').send({ username: ['admin'], password: 'x' }),
      call(app, 'post', '/api/auth/register').send({ token: 5, username: 'x', password: 'y' }),
      call(app, 'post', '/api/auth/reset-password').send({ token: ['x'], password: 'y' }),
      call(app, 'patch', '/api/auth/username', token).send({ newUsername: 5, currentPassword: 'x' }),
      call(app, 'patch', '/api/auth/password', token).send({ currentPassword: 5, newPassword: 'x' }),
      call(app, 'post', '/api/invitations', token).send({ email: ['someone@example.com'] }),
    ];
    for (const res of await Promise.all(requests)) expect(res.status).toBe(400);
    // Never reveals whether an address is known, so not an error either
    expect((await call(app, 'post', '/api/auth/forgot-password').send({ email: ['a@example.com'] })).status).toBe(200);
  });
});
