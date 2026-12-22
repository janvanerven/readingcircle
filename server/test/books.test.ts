import { beforeAll, describe, expect, it } from 'vitest';
import { call, createMember, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let adminToken: string;
let ann: string;
let bob: string;

beforeAll(async () => {
  app = await setupApp();
  adminToken = (await setupAdmin(app)).token;
  ann = (await createMember(app, adminToken, 'ann')).token;
  bob = (await createMember(app, adminToken, 'bob')).token;
});

describe('book permissions', () => {
  it('lets only the person who added a book, or an admin, change it', async () => {
    expect((await call(app, 'get', '/api/books')).status).toBe(401);
    expect((await call(app, 'post', '/api/books', ann).send({ title: 'Dune' })).status).toBe(400);

    const created = await call(app, 'post', '/api/books', ann).send({ title: ' Dune ', author: 'Frank Herbert' });
    expect(created.status).toBe(201);
    expect(created.body.title).toBe('Dune');
    const url = `/api/books/${created.body.id}`;

    expect((await call(app, 'put', url, bob).send({ title: 'Mine now' })).status).toBe(403);
    expect((await call(app, 'delete', url, bob)).status).toBe(403);
    expect((await call(app, 'put', url, ann).send({ year: '1965' })).status).toBe(200);
    expect((await call(app, 'put', url, adminToken).send({ country: 'US' })).status).toBe(200);
    expect((await call(app, 'get', url, bob)).body).toMatchObject({ title: 'Dune', year: '1965', country: 'US' });
    expect((await call(app, 'delete', url, adminToken)).status).toBe(200);
    expect((await call(app, 'get', url, ann)).status).toBe(404);
  });
});

describe('bulk import', () => {
  const rows = [
    { title: 'Emma', author: 'Jane Austen' },
    { title: '  emma ', author: 'JANE  AUSTEN' },
    { title: 'Ulysses', author: 'James Joyce' },
    { title: 'No author' },
  ];

  it('is for admins only', async () => {
    expect((await call(app, 'post', '/api/books/import', ann).send({ books: rows })).status).toBe(403);
  });

  it('skips duplicates within the file and against existing books', async () => {
    const first = await call(app, 'post', '/api/books/import', adminToken).send({ books: rows });
    expect(first.body).toMatchObject({ imported: 2, skipped: 1 });
    expect(first.body.errors).toEqual([{ row: 4, error: 'Title and author are required' }]);

    const second = await call(app, 'post', '/api/books/import', adminToken).send({ books: rows });
    expect(second.body).toMatchObject({ imported: 0, skipped: 3 });
    expect((await call(app, 'get', '/api/books', adminToken)).body).toHaveLength(2);
  });
});
