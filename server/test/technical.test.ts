import type { Router } from 'express';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authRoutes } from '../src/routes/auth';
import { bookRoutes } from '../src/routes/books';
import { exportRoutes } from '../src/routes/export';
import { importJobRoutes } from '../src/routes/importJobs';
import { invitationRoutes } from '../src/routes/invitations';
import { meetRoutes } from '../src/routes/meets';
import { userRoutes } from '../src/routes/users';
import { BACKUP_CODE_TTL_MS, SETUP_SESSION_TTL_MS, createBackupCode, discardBackupCode } from '../src/services/backupCode';
import { call, createMember, nextClientIp, setupAdmin, setupApp, type App } from './helpers';

const mail = vi.hoisted(() => ({
  fail: false,
  transports: [] as Record<string, unknown>[],
  sent: [] as { from: string; to: string; subject: string; html: string }[],
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: (options: Record<string, unknown>) => {
      mail.transports.push(options);
      return {
        sendMail: async (message: (typeof mail.sent)[number]) => {
          if (mail.fail) throw new Error('535 Authentication failed');
          mail.sent.push(message);
          return { message: '{}' };
        },
      };
    },
  },
}));

let app: App;
let admin: string;

const SERVER = { host: 'smtp.example.com', port: 465, secure: true, user: 'circle', password: 's3cret', from: 'Reading Circle <circle@example.com>' };

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
});
beforeEach(() => {
  mail.fail = false;
  mail.sent.length = 0;
  mail.transports.length = 0;
});
afterEach(() => vi.useRealTimers());

const enter = (code: string, ip = nextClientIp()) =>
  request(app).post('/api/technical/login').set('X-Forwarded-For', ip).send({ code });

/** A signed-in Technical Admin. */
async function session() {
  const res = await enter(createBackupCode());
  expect(res.status).toBe(200);
  const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
  const pair = cookie.split(';')[0]!;
  const send = (method: 'get' | 'put' | 'post' | 'delete', url: string) => call(app, method, `/api/technical${url}`).set('Cookie', pair);
  return { cookie, pair, send };
}

describe('the backup code', () => {
  it('works once, however it is typed', async () => {
    const code = createBackupCode();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect((await enter(` ${code.toLowerCase().replace(/-/g, ' ')}`)).status).toBe(200);
    expect((await enter(code)).body.code).toBe('WRONG_CODE');
  });

  it('is replaced by a newer one, expires, and does not outlive a restart', async () => {
    const first = createBackupCode();
    const second = createBackupCode();
    expect((await enter(first)).status).toBe(400);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + BACKUP_CODE_TTL_MS });
    expect((await enter(second)).status).toBe(400);
    vi.useRealTimers();
    const third = createBackupCode();
    discardBackupCode();
    expect((await enter(third)).status).toBe(400);
  });

  it('shuts a visitor out after five wrong codes, and nobody else', async () => {
    const code = createBackupCode();
    const ip = nextClientIp();
    for (let i = 0; i < 5; i++) expect((await enter('AAAA-AAAA-AAAA', ip)).status).toBe(400);
    expect((await enter(code, ip)).status).toBe(429);
    expect((await enter(code)).status).toBe(200);
  });
});

describe('a set-up session', () => {
  it('is needed for the technical settings; being an admin is not enough', async () => {
    expect((await call(app, 'get', '/api/technical')).status).toBe(401);
    expect((await call(app, 'get', '/api/technical', admin)).status).toBe(401);
    expect((await call(app, 'put', '/api/technical/email', admin).send(SERVER)).status).toBe(401);
  });

  it('lasts an hour and ends on signing out', async () => {
    const technical = await session();
    expect(technical.cookie).toMatch(/HttpOnly/);
    expect(technical.cookie).toMatch(/Path=\/api\/technical/);
    expect((await technical.send('get', '')).status).toBe(200);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + SETUP_SESSION_TTL_MS });
    expect((await technical.send('get', '')).status).toBe(401);
    vi.useRealTimers();
    await technical.send('post', '/logout');
    expect((await technical.send('get', '')).status).toBe(401);
  });

  it('opens nothing that belongs to the members', async () => {
    const { pair } = await session();
    const token = pair.split('=')[1]!;
    // Pages that work without a login; every other route has to refuse
    const open = ['/api/auth/login', '/api/auth/register', '/api/auth/invitation/:token', '/api/auth/config', '/api/auth/logout',
      '/api/auth/forgot-password', '/api/auth/reset-password'];
    const routers: [string, Router][] = [
      ['/api/auth', authRoutes], ['/api/users', userRoutes], ['/api/books', bookRoutes], ['/api/meets', meetRoutes],
      ['/api/invitations', invitationRoutes], ['/api/export', exportRoutes], ['/api/import-jobs', importJobRoutes],
    ];
    const routes: { method: string; path: string }[] = [];
    const walk = (prefix: string, router: Router) => {
      for (const layer of router.stack) {
        if (layer.route) {
          const { path, stack } = layer.route;
          for (const method of new Set(stack.map(l => l.method))) routes.push({ method, path: prefix + (path === '/' ? '' : path) });
        } else if ('stack' in layer.handle) {
          walk(prefix, layer.handle as unknown as Router);
        }
      }
    };
    for (const [prefix, router] of routers) walk(prefix, router);
    expect(routes.length).toBeGreaterThan(50);

    const answers = await Promise.all(routes.filter(r => !open.includes(r.path)).map(async ({ method, path }) => {
      const res = await call(app, method as 'get', path.replace(/:\w+/g, 'x'), token).set('Cookie', pair).send({});
      return `${res.status} ${method} ${path}`;
    }));
    expect(answers.filter(a => !a.startsWith('401'))).toEqual([]);
  });

  it('shows when a code was used before', async () => {
    await enter(createBackupCode(), '10.9.9.9');
    const { send } = await session();
    expect((await send('get', '')).body.previousSignIn).toEqual({ at: expect.any(String), ip: '10.9.9.9' });
  });
});

describe('the mail server', () => {
  it('is set in the app and used from then on, without a restart', async () => {
    expect((await call(app, 'get', '/api/auth/config')).body).toEqual({ emailEnabled: false });
    const { send } = await session();
    const saved = await send('put', '/email').send(SERVER);
    expect(saved.body.email).toEqual({
      source: 'app', environmentAvailable: false, host: 'smtp.example.com', port: 465, secure: true, user: 'circle', hasPassword: true, from: SERVER.from,
    });
    expect(JSON.stringify(saved.body)).not.toContain('s3cret');
    expect((await call(app, 'get', '/api/auth/config')).body).toEqual({ emailEnabled: true });

    expect((await send('post', '/email/test').send({ to: 'jan@example.com' })).status).toBe(200);
    expect(mail.transports[mail.transports.length - 1]).toMatchObject({ host: 'smtp.example.com', port: 465, secure: true, auth: { user: 'circle', pass: 's3cret' } });
    expect(mail.sent[mail.sent.length - 1]).toMatchObject({ to: 'jan@example.com', from: SERVER.from });

    mail.fail = true;
    const refused = await send('post', '/email/test').send({ to: 'jan@example.com' });
    expect(refused.status).toBe(502);
    expect(refused.body.error).toContain('535 Authentication failed');
  });

  it('keeps the password until the server or the username changes', async () => {
    const { send } = await session();
    await send('put', '/email').send(SERVER);
    const { password: _password, ...rest } = SERVER;
    expect((await send('put', '/email').send({ ...rest, port: 587, secure: false })).body.email).toMatchObject({ port: 587, hasPassword: true });
    expect((await send('put', '/email').send({ ...rest, host: 'elsewhere.example.com' })).body.code).toBe('PASSWORD_NEEDED');
    expect((await send('put', '/email').send({ ...rest, user: '' })).body.email).toMatchObject({ user: '', hasPassword: false });
  });

  it('refuses settings that cannot work', async () => {
    const { send } = await session();
    for (const wrong of [{ host: '' }, { host: 'http://x' }, { port: 0 }, { port: '587' }, { secure: 'yes' }, { from: 'nobody' }, { from: 'A <a@example.com>\nBcc: b@example.com' }]) {
      expect((await send('put', '/email').send({ ...SERVER, ...wrong })).status).toBe(400);
    }
  });

  it('can be handed back to the environment', async () => {
    const { send } = await session();
    await send('put', '/email').send(SERVER);
    process.env.SMTP_HOST = 'env.example.com';
    try {
      expect((await send('get', '')).body.email).toMatchObject({ source: 'app', host: 'smtp.example.com', environmentAvailable: true });
      expect((await send('delete', '/email')).body.email).toMatchObject({ source: 'environment', host: 'env.example.com' });
    } finally {
      process.env.SMTP_HOST = '';
    }
    expect((await send('get', '')).body.email.source).toBe('none');
  });

  it('leaves its password out of the database backup, and a waiting code too', async () => {
    const { send } = await session();
    await send('put', '/email').send(SERVER);
    createBackupCode();
    const res = await call(app, 'get', '/api/export/backup', admin).buffer().parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => done(null, Buffer.concat(chunks)));
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-test-'));
    try {
      fs.writeFileSync(path.join(dir, 'copy.db'), res.body as Buffer);
      const copy = new Database(path.join(dir, 'copy.db'));
      const meta = Object.fromEntries((copy.prepare('SELECT key, value FROM app_meta').all() as { key: string; value: string }[]).map(r => [r.key, r.value]));
      copy.close();
      expect(JSON.parse(meta['settings.email']!)).toMatchObject({ host: 'smtp.example.com', pass: '' });
      expect(meta.backupCode).toBeUndefined();
      expect((res.body as Buffer).includes('s3cret')).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    await send('delete', '/email');
  });
});

describe('the general settings', () => {
  it('decide the links in emails', async () => {
    const { send } = await session();
    const general = { appUrl: 'https://circle.example.com/', timeZone: 'Europe/Amsterdam', remindersEnabled: true, reminderDays: 3 };
    expect((await send('put', '/general').send(general)).body.general).toEqual({ ...general, appUrl: 'https://circle.example.com' });
    const member = await createMember(app, admin, 'linked');
    const link = await call(app, 'post', `/api/users/${member.id}/reset-link`, admin);
    expect(link.body.resetUrl).toMatch(/^https:\/\/circle\.example\.com\/reset-password\//);

    for (const wrong of [{ appUrl: 'circle' }, { appUrl: 'javascript:alert(1)' }, { timeZone: 'Mars' }, { reminderDays: 0 }, { reminderDays: 2.5 }]) {
      expect((await send('put', '/general').send({ ...general, ...wrong })).status).toBe(400);
    }
  });
});
