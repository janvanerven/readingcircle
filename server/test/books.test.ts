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

describe('adding and editing', () => {
  it('refuses a second copy of a book', async () => {
    const first = await call(app, 'post', '/api/books', ann).send({ title: 'Beloved', author: 'Toni Morrison' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ isRead: false, candidateCount: 0 });
    expect((await call(app, 'post', '/api/books', bob).send({ title: ' beloved', author: 'TONI  MORRISON' })).status).toBe(409);

    const other = await call(app, 'post', '/api/books', ann).send({ title: 'Jazz', author: 'Toni Morrison' });
    const url = `/api/books/${other.body.id}`;
    expect((await call(app, 'put', url, ann).send({ title: 'Beloved' })).status).toBe(409);
    // Saving a book under its own name is not a duplicate
    expect((await call(app, 'put', url, ann).send({ title: 'Jazz', author: 'Toni Morrison', year: '1992' })).status).toBe(200);
  });

  it('cleans up edited fields like new ones', async () => {
    const created = await call(app, 'post', '/api/books', ann).send({ title: 'Sula', author: 'Toni Morrison', introduction: 'Intro' });
    const url = `/api/books/${created.body.id}`;
    expect((await call(app, 'put', url, ann).send({ title: '  Sula (1973)  ', introduction: '' })).status).toBe(200);
    expect((await call(app, 'get', url, ann)).body)
      .toMatchObject({ title: 'Sula (1973)', introduction: null, isRead: false, candidateCount: 0 });
  });

  it('refuses a comment that is not text', async () => {
    const created = await call(app, 'post', '/api/books', ann).send({ title: 'Tar Baby', author: 'Toni Morrison' });
    const url = `/api/books/${created.body.id}/comments`;
    expect((await call(app, 'post', url, ann).send({ content: 5 })).status).toBe(400);
    expect((await call(app, 'post', url, ann).send({ content: ' Good. ' })).body.content).toBe('Good.');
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
    const titles = ((await call(app, 'get', '/api/books', adminToken)).body as { title: string }[]).map(b => b.title);
    expect(titles.filter(title => ['Emma', 'Ulysses'].includes(title))).toHaveLength(2);
  });
});
