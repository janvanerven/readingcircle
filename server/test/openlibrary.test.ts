import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookupBook, OpenLibraryError, setFetchImpl } from '../src/lib/openlibrary';
import { openLibraryResponse } from './helpers';

// Fake timers skip the one-second throttle between requests
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

async function run<T>(promise: Promise<T>): Promise<T> {
  const settled = promise.then(
    value => ({ ok: true as const, value }),
    error => ({ ok: false as const, error }),
  );
  await vi.runAllTimersAsync();
  const result = await settled;
  if (!result.ok) throw result.error;
  return result.value;
}

function lookup(docs: unknown[], title: string, author?: string) {
  setFetchImpl(async () => openLibraryResponse(docs));
  return run(lookupBook(title, author));
}

const doc = (title: string, author: string, extra: object = {}) => ({ title, author_name: [author], ...extra });

describe('title and author normalisation', () => {
  it.each([
    ['The Hobbit', 'Hobbit'],
    ['De avonden', 'Avonden'],
    ['Les Misérables', 'les miserables'],
    ["Ender’s Game", 'Enders game'],
    ['Dune: the graphic novel', 'Dune'],
  ])('treats %s and %s as the same title', async (wanted, found) => {
    const [result] = await lookup([doc(found, 'Someone')], wanted);
    expect(result?.confidence).toBe('exact');
  });

  it('matches authors regardless of name order and initials', async () => {
    const [result] = await lookup([doc('The Hobbit', 'John Ronald Reuel Tolkien')], 'The Hobbit', 'Tolkien, J.R.R.');
    expect(result?.confidence).toBe('exact');
  });
});

describe('confidence and ranking', () => {
  it('scores a same title by another author as close and an unrelated title as weak', async () => {
    const results = await lookup(
      [doc('Gardening for beginners', 'A'), doc('Emma', 'Someone Else'), doc('Emma', 'Jane Austen')],
      'Emma', 'Jane Austen',
    );
    expect(results.map(r => [r.author, r.confidence])).toEqual([
      ['Jane Austen', 'exact'],
      ['Someone Else', 'close'],
      ['A', 'weak'],
    ]);
  });

  it('treats a small typo as close', async () => {
    const [result] = await lookup([doc('Frankenstein', 'Mary Shelley')], 'Frankenstain', 'Mary Shelley');
    expect(result?.confidence).toBe('close');
  });

  it('does not treat two different subtitles as the same book', async () => {
    const [result] = await lookup([doc('Dune: Messiah', 'Frank Herbert')], 'Dune: House Atreides', 'Frank Herbert');
    expect(result?.confidence).not.toBe('exact');
  });

  it('prefers more editions at equal confidence and removes duplicate records', async () => {
    const results = await lookup([
      doc('Emma', 'Jane Austen', { edition_count: 2, key: '/works/small' }),
      doc('Emma', 'Jane Austen', { edition_count: 900, key: '/works/big' }),
    ], 'Emma');
    expect(results).toHaveLength(1);
    expect(results[0]?.sourceKey).toBe('/works/big');
  });

  it('maps fields and leaves out results without an author', async () => {
    const results = await lookup([
      { title: 'Emma' },
      doc('Emma', 'Jane Austen', { first_publish_year: 1815, cover_i: 42, language: ['eng'] }),
    ], 'Emma');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      year: '1815',
      originalLanguage: 'English',
      coverUrl: 'https://covers.openlibrary.org/b/id/42-M.jpg',
    });
  });

  it('returns at most five results', async () => {
    const docs = Array.from({ length: 8 }, (_, i) => doc('Emma', `Author ${i}`));
    expect(await lookup(docs, 'Emma')).toHaveLength(5);
  });
});

describe('failures', () => {
  it('reports a server error as retryable and a client error as not', async () => {
    setFetchImpl(async () => new Response('', { status: 500 }));
    await expect(run(lookupBook('Emma'))).rejects.toMatchObject({ name: 'OpenLibraryError', retryable: true });
    setFetchImpl(async () => new Response('', { status: 400 }));
    await expect(run(lookupBook('Emma'))).rejects.toMatchObject({ retryable: false });
  });

  it('wraps network errors', async () => {
    setFetchImpl(async () => { throw new TypeError('fetch failed'); });
    await expect(run(lookupBook('Emma'))).rejects.toBeInstanceOf(OpenLibraryError);
  });
});
