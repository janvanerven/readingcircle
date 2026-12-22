import request from 'supertest';
import { expect } from 'vitest';
import { createApp } from '../src/app';
import { sqlite } from '../src/db';
import { initializeDatabase } from '../src/db/init';
import { setFetchImpl } from '../src/lib/openlibrary';
import { initDummyHash, seedAdmin } from '../src/services/auth';

export const PASSWORD = 'Passw0rd!';

export function openLibraryResponse(docs: unknown[] = []): Response {
  return new Response(JSON.stringify({ docs }), { headers: { 'content-type': 'application/json' } });
}

export async function setupApp() {
  // Never reach the real network; tests that care about lookups replace this
  setFetchImpl(async () => openLibraryResponse());
  initializeDatabase(sqlite);
  await initDummyHash();
  await seedAdmin();
  return createApp();
}

export type App = ReturnType<typeof createApp>;

// The rate limiters count per client address. The test client connects over loopback, which is a
// trusted proxy by default, so a fresh X-Forwarded-For keeps each request in its own bucket.
let clientCount = 0;
export function nextClientIp(): string {
  clientCount++;
  return `10.${(clientCount >> 16) & 255}.${(clientCount >> 8) & 255}.${clientCount & 255}`;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export function call(app: App, method: Method, url: string, token?: string) {
  const req = request(app)[method](url).set('X-Forwarded-For', nextClientIp());
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

/** The "refreshToken=..." pair from a response, ready to send back as a Cookie header. */
export function refreshCookie(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.map(c => c.split(';')[0]!).find(c => /^refreshToken=.+/.test(c));
  if (!cookie) throw new Error('No refresh cookie in response');
  return cookie;
}

export async function login(app: App, username: string, password: string) {
  return call(app, 'post', '/api/auth/login').send({ username, password });
}

/** Logs in the seeded admin and completes account setup. */
export async function setupAdmin(app: App) {
  const first = await login(app, 'admin', process.env.ADMIN_PASSWORD!);
  const res = await call(app, 'post', '/api/auth/setup', first.body.accessToken)
    .send({ username: 'admin', password: PASSWORD, email: 'admin@example.com' });
  expect(res.status).toBe(200);
  return { token: res.body.accessToken as string, id: res.body.user.id as string, cookie: refreshCookie(res) };
}

export async function invite(app: App, adminToken: string, email: string) {
  return call(app, 'post', '/api/invitations', adminToken).send({ email });
}

export async function createMember(app: App, adminToken: string, username: string) {
  const invitation = await invite(app, adminToken, `${username}@example.com`);
  const inviteToken = (invitation.body.inviteUrl as string).split('/').pop()!;
  const res = await call(app, 'post', '/api/auth/register').send({ token: inviteToken, username, password: PASSWORD });
  expect(res.status).toBe(200);
  return { token: res.body.accessToken as string, id: res.body.user.id as string, cookie: refreshCookie(res) };
}
