import { AVATAR_MAX_BYTES } from '@readingcircle/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
let app: App;
let admin: string;

beforeAll(async () => {
  app = await setupApp();
  admin = (await setupAdmin(app)).token;
});

const upload = (token: string | undefined, data: Buffer, type = 'image/png') =>
  call(app, 'put', '/api/users/me/avatar', token).set('Content-Type', type).send(data);
const avatars = async () => (await call(app, 'get', '/api/users/avatars', admin)).body as Record<string, string>;

describe('profile pictures', () => {
  it('are uploaded, shown, replaced and removed', async () => {
    const member = await createMember(app, admin, 'pictured');
    const first = (await upload(member.token, PNG)).body.id as string;
    expect(await avatars()).toEqual({ [member.id]: first });

    // An <img> asks for it without a token
    const image = await call(app, 'get', `/api/avatars/${first}`);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.body).toEqual(PNG);

    const second = (await upload(member.token, PNG)).body.id as string;
    expect(second).not.toBe(first);
    expect((await call(app, 'get', `/api/avatars/${first}`)).status).toBe(404);

    await call(app, 'delete', '/api/users/me/avatar', member.token);
    expect(await avatars()).toEqual({});
  });

  it('are pictures of a reasonable size, whatever they claim to be', async () => {
    expect((await upload(admin, Buffer.from('<svg onload="alert(1)"/>'), 'image/svg+xml')).status).toBe(400);
    expect((await upload(admin, Buffer.from('<html>'), 'image/png')).status).toBe(400);
    expect((await call(app, 'put', '/api/users/me/avatar', admin).send({})).status).toBe(400);
    expect((await upload(admin, Buffer.concat([PNG, Buffer.alloc(AVATAR_MAX_BYTES)]))).status).toBe(413);
    expect((await upload(undefined, PNG)).status).toBe(401);
  });

  it('go when the member goes, with or without history', async () => {
    const plain = await createMember(app, admin, 'plain');
    const reader = await createMember(app, admin, 'reader');
    await call(app, 'post', '/api/books', reader.token).send({ title: 'Kept', author: 'X' });
    for (const m of [plain, reader]) await upload(m.token, PNG);
    expect((await call(app, 'delete', `/api/users/${plain.id}`, admin)).body.disabled).toBe(false);
    expect((await call(app, 'delete', `/api/users/${reader.id}`, admin)).body.disabled).toBe(true);
    expect(await avatars()).toEqual({});
  });
});
