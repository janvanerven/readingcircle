import { beforeAll, describe, expect, it, vi } from 'vitest';
import { setFetchImpl } from '../src/lib/openlibrary';
import type { ImportJob } from '@readingcircle/shared';
import { call, createMember, openLibraryResponse, setupAdmin, setupApp, type App } from './helpers';

let app: App;
let token: string;

beforeAll(async () => {
  app = await setupApp();
  token = (await setupAdmin(app)).token;
});

const start = (rows: object[]) => call(app, 'post', '/api/import-jobs', token).send({ rows });
const getJob = async (id: string) => (await call(app, 'get', `/api/import-jobs/${id}`, token)).body as ImportJob;

// The worker sends at most one request per second
async function waitForReview(id: string): Promise<ImportJob> {
  return vi.waitFor(async () => {
    const job = await getJob(id);
    expect(job.status).toBe('review');
    return job;
  }, { timeout: 20_000, interval: 100 });
}

const stubLookups = () => setFetchImpl(async input => {
  const title = new URL(String(input)).searchParams.get('title');
  if (title === 'Broken') return new Response('', { status: 400 });
  return openLibraryResponse(title === 'Dune'
    ? [{ key: '/works/dune', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965 }]
    : []);
});

describe('import job', () => {
  it('is for admins only and validates its rows', async () => {
    const member = await createMember(app, token, 'ann');
    expect((await call(app, 'post', '/api/import-jobs', member.token).send({ rows: [{ title: 'x' }] })).status).toBe(403);
    expect((await start([])).status).toBe(400);
    expect((await start([{ author: 'No title' }])).status).toBe(400);
  });

  it('looks rows up, takes a review edit and commits', async () => {
    stubLookups();
    const created = await start([
      { title: 'Dune' },
      { title: 'Obscure Book' },
      { title: 'Own Book', author: 'Me' },
      { title: 'Broken', author: 'Still Fine' },
      { title: 'Skip Me', author: 'Somebody' },
    ]);
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    const job = await waitForReview(id);
    expect(job.processed).toBe(5);
    expect(job.rows.map(r => r.status)).toEqual(['matched', 'not_found', 'matched', 'matched', 'matched']);
    expect(job.rows[0]!.resolved).toMatchObject({ author: 'Frank Herbert', year: '1965' });

    const rowUrl = (i: number) => `/api/import-jobs/${id}/rows/${job.rows[i]!.id}`;
    const edited = await call(app, 'put', rowUrl(1), token).send({ author: 'Found It' });
    expect(edited.body).toMatchObject({ status: 'matched', resolved: { author: 'Found It' } });
    expect((await call(app, 'put', rowUrl(4), token).send({ skip: true })).body.status).toBe('skipped');
    expect((await call(app, 'put', rowUrl(0), token).send({ candidateIndex: 7 })).status).toBe(400);

    const committed = await call(app, 'post', `/api/import-jobs/${id}/commit`, token);
    expect(committed.body).toEqual({ imported: 4, skipped: 1, errors: [] });
    expect((await call(app, 'post', `/api/import-jobs/${id}/commit`, token)).status).toBe(409);

    const books = await call(app, 'get', '/api/books', token);
    expect((books.body as { title: string }[]).map(b => b.title).sort())
      .toEqual(['Broken', 'Dune', 'Obscure Book', 'Own Book']);
  });

  it('allows only one active job and can cancel it', async () => {
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    setFetchImpl(async () => {
      await gate;
      return openLibraryResponse();
    });

    const first = await start([{ title: 'Slow' }]);
    expect(first.status).toBe(201);
    expect((await start([{ title: 'Another' }])).status).toBe(409);

    expect((await call(app, 'delete', `/api/import-jobs/${first.body.id}`, token)).status).toBe(200);
    release();
    expect((await getJob(first.body.id)).status).toBe('cancelled');
  });
});
