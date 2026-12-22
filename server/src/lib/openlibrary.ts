import type { BookLookupResult, LookupConfidence } from '@readingcircle/shared';

const USER_AGENT = 'ReadingCircle (self-hosted book club app)';
const REQUEST_TIMEOUT_MS = 8000;
const MIN_INTERVAL_MS = 1000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;
const MAX_RESULTS = 5;
const MAX_AUTHORS = 3;

/** The lookup itself failed (network, timeout, HTTP error), as opposed to finding nothing. */
export class OpenLibraryError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
    this.name = 'OpenLibraryError';
  }
}

interface SearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  language?: string[];
  edition_count?: number;
}

interface RequestOptions {
  /** Fail instead of waiting longer than this for the throttle. Default: wait as long as needed. */
  maxWaitMs?: number;
}

let fetchImpl: typeof fetch = (input, init) => fetch(input, init);

/** Replace the HTTP client, e.g. with a stub in tests. */
export function setFetchImpl(impl: typeof fetch): void {
  fetchImpl = impl;
}

function getBaseUrl(): string {
  return (process.env.OPENLIBRARY_BASE_URL || 'https://openlibrary.org').replace(/\/+$/, '');
}

/** Sleep without keeping the process alive. */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms).unref();
  });
}

// === Process-wide throttle ===

let nextSlotAt = 0;
let blockedUntil = 0;
let consecutiveRateLimits = 0;

async function acquireSlot(maxWaitMs: number): Promise<void> {
  for (;;) {
    const now = Date.now();
    const slotAt = Math.max(now, nextSlotAt, blockedUntil);
    if (slotAt - now > maxWaitMs) {
      throw new OpenLibraryError('Too many Open Library requests are waiting', true);
    }
    nextSlotAt = slotAt + MIN_INTERVAL_MS;
    if (slotAt > now) await sleep(slotAt - now);
    // Open Library may have asked us to back off while we were waiting
    if (Date.now() >= blockedUntil) return;
  }
}

function backOff(retryAfter: string | null): void {
  consecutiveRateLimits++;
  const seconds = Number(retryAfter);
  const requested = retryAfter === null ? NaN : Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
  const delay = requested > 0 ? requested : 5000 * 2 ** Math.min(consecutiveRateLimits - 1, 4);
  blockedUntil = Math.max(blockedUntil, Date.now() + Math.min(delay, MAX_BACKOFF_MS));
}

async function search(params: Record<string, string>, { maxWaitMs = Infinity }: RequestOptions = {}): Promise<SearchDoc[]> {
  await acquireSlot(maxWaitMs);

  try {
    const res = await fetchImpl(`${getBaseUrl()}/search.json?${new URLSearchParams(params)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 429 || res.status === 503) {
      backOff(res.headers.get('retry-after'));
    } else {
      consecutiveRateLimits = 0;
    }
    if (!res.ok) {
      throw new OpenLibraryError(`Open Library responded with status ${res.status}`, res.status === 429 || res.status >= 500);
    }
    const data = await res.json() as { docs?: SearchDoc[] } | null;
    return Array.isArray(data?.docs) ? data.docs : [];
  } catch (err) {
    if (err instanceof OpenLibraryError) throw err;
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    throw new OpenLibraryError(timedOut ? 'Open Library did not respond in time' : 'Open Library could not be reached', true);
  }
}

// === Matching ===

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function normalizeTitle(text: string): string {
  return normalize(text).replace(/^(?:the|a|an|de|het|een) (?=.)/, '');
}

function parseTitle(title: string): { full: string; main: string } {
  const full = normalizeTitle(title);
  const main = normalizeTitle(title.split(/:|\s[-–—]\s/)[0]!);
  return { full, main: main || full };
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

function containsWords(text: string, words: string): boolean {
  return words !== '' && ` ${text} `.includes(` ${words} `);
}

function isSimilar(a: string, b: string): boolean {
  if (containsWords(a, b) || containsWords(b, a)) return true;
  const length = Math.min(a.length, b.length);
  const allowed = length < 4 ? 0 : Math.min(3, Math.max(1, Math.floor(length * 0.15)));
  return Math.abs(a.length - b.length) <= allowed && editDistance(a, b) <= allowed;
}

/** Tolerates name order and initials: "Tolkien, J.R.R." matches "John Ronald Reuel Tolkien". */
function authorMatches(wanted: string, name: string): boolean {
  const a = normalize(wanted);
  const b = normalize(name);
  if (containsWords(a, b) || containsWords(b, a)) return true;
  const words = (s: string) => s.split(' ').filter(w => w.length > 1);
  const isSubset = (x: string[], y: string[]) => x.length > 0 && x.every(w => y.includes(w));
  return isSubset(words(a), words(b)) || isSubset(words(b), words(a));
}

function getConfidence(title: string, author: string | undefined, docTitle: string, docAuthors: string[]): LookupConfidence {
  const wanted = parseTitle(title);
  const found = parseTitle(docTitle);
  // Titles without any letters or digits normalize to nothing and can't be compared
  if (!wanted.full || !found.full) return 'weak';

  // A subtitle on one side is ignored; two different subtitles usually mean two different books
  const bothHaveSubtitle = wanted.main !== wanted.full && found.main !== found.full;
  const sameTitle = wanted.full === found.full || (!bothHaveSubtitle && wanted.main === found.main);

  if (sameTitle && (!author || docAuthors.some(name => authorMatches(author, name)))) return 'exact';
  if (sameTitle || isSimilar(wanted.main, found.main) || isSimilar(wanted.full, found.full)) return 'close';
  return 'weak';
}

// === Mapping ===

const LANGUAGE_NAMES: Record<string, string> = {
  eng: 'English',
  dut: 'Dutch',
  nld: 'Dutch',
  fre: 'French',
  fra: 'French',
  ger: 'German',
  deu: 'German',
  spa: 'Spanish',
  ita: 'Italian',
  rus: 'Russian',
  jpn: 'Japanese',
  por: 'Portuguese',
  swe: 'Swedish',
  nor: 'Norwegian',
  dan: 'Danish',
};

// Open Library lists the languages of all editions, so this only says something when there is just one
function getOriginalLanguage(languages: string[] | undefined): string | null {
  return languages?.length === 1 ? LANGUAGE_NAMES[languages[0]!] ?? null : null;
}

function getCoverUrl(coverId: number | undefined): string | null {
  // Open Library uses -1 for "no cover"
  return coverId && coverId > 0 ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null;
}

const CONFIDENCE_RANK: Record<LookupConfidence, number> = { exact: 0, close: 1, weak: 2 };

/**
 * Searches Open Library for a book. Returns up to 5 results, best first.
 * Throws OpenLibraryError if the lookup failed; an empty array means nothing was found.
 */
export async function lookupBook(title: string, author?: string, options?: RequestOptions): Promise<BookLookupResult[]> {
  const docs = await search({
    title,
    ...(author && { author }),
    limit: '10',
    fields: 'key,title,author_name,first_publish_year,cover_i,language,edition_count',
  }, options);

  const ranked = docs
    .flatMap(doc => {
      const names = doc.author_name?.filter(Boolean) ?? [];
      // Without a title and an author a result can't be added as a book
      if (!doc.title || names.length === 0) return [];
      const result: BookLookupResult = {
        title: doc.title.slice(0, 500),
        author: names.slice(0, MAX_AUTHORS).join(', ').slice(0, 200),
        year: doc.first_publish_year ? String(doc.first_publish_year) : null,
        originalLanguage: getOriginalLanguage(doc.language),
        coverUrl: getCoverUrl(doc.cover_i),
        sourceKey: doc.key ?? '',
        confidence: getConfidence(title, author, doc.title, names),
      };
      return [{ result, editions: doc.edition_count ?? 0 }];
    })
    .sort((a, b) =>
      CONFIDENCE_RANK[a.result.confidence] - CONFIDENCE_RANK[b.result.confidence] || b.editions - a.editions);

  // Open Library often holds several records of the same work; keep the best one
  const seen = new Set<string>();
  return ranked
    .map(r => r.result)
    .filter(r => {
      const key = `${normalize(r.title)}\u0000${normalize(r.author)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_RESULTS);
}

/**
 * Fetches a book cover URL from the Open Library API.
 * Returns the cover URL or null if not found.
 */
export async function fetchCoverUrl(title: string, author: string): Promise<string | null> {
  try {
    const docs = await search({ title, author, limit: '10', fields: 'cover_i' });
    return docs.map(d => getCoverUrl(d.cover_i)).find(Boolean) ?? null;
  } catch {
    return null;
  }
}
