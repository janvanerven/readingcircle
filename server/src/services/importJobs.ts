import { isDeepStrictEqual } from 'util';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type {
  BookLookupResult,
  ImportBookFields,
  ImportJob,
  ImportJobCommitResult,
  ImportJobRow,
  ImportJobSummary,
  ImportRowStatus,
  LookupConfidence,
} from '@readingcircle/shared';
import { db, schema, sqlite } from '../db';
import { bookKey, BOOK_TEXT_FIELDS, getExistingBookKeys, isValidCoverUrl, validateBookFields } from '../lib/books';
import { lookupBook, OpenLibraryError, sleep } from '../lib/openlibrary';
import { AppError } from '../middleware/error';

const MAX_ROWS = 500;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;
const MAX_ROW_CANDIDATES = 3;
const ACTIVE_STATUSES = ['pending', 'running'] as const;

type JobRecord = typeof schema.importJobs.$inferSelect;
type RowRecord = typeof schema.importJobRows.$inferSelect;
type RowInput = ImportJobRow['input'];

export interface RowUpdate {
  fields: Partial<ImportBookFields>;
  candidateIndex?: number;
  skip?: boolean;
}

// === Reading ===

function toRow(row: RowRecord): ImportJobRow {
  const { id, position, input, resolved, status, confidence, candidates, message } = row;
  return { id, position, input, resolved, status, confidence, candidates, message };
}

function toSummary(job: JobRecord, counts: ImportJobSummary['counts']): ImportJobSummary {
  const { id, status, total, processed, createdAt, updatedAt } = job;
  return { id, status, total, processed, createdAt, updatedAt, counts };
}

function getRecord(id: string): JobRecord {
  const job = db.select().from(schema.importJobs).where(eq(schema.importJobs.id, id)).get();
  if (!job) throw new AppError(404, 'Import job not found');
  return job;
}

function getRows(jobId: string): RowRecord[] {
  return db.select().from(schema.importJobRows)
    .where(eq(schema.importJobRows.jobId, jobId))
    .orderBy(asc(schema.importJobRows.position))
    .all();
}

export function getImportJob(id: string): ImportJob {
  const job = getRecord(id);
  const rows = getRows(id);
  const counts: ImportJobSummary['counts'] = {};
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  return { ...toSummary(job, counts), rows: rows.map(toRow) };
}

export function listImportJobs(): ImportJobSummary[] {
  const countsByJob = new Map<string, ImportJobSummary['counts']>();
  const counts = db.select({
    jobId: schema.importJobRows.jobId,
    status: schema.importJobRows.status,
    count: sql<number>`count(*)`,
  })
    .from(schema.importJobRows)
    .groupBy(schema.importJobRows.jobId, schema.importJobRows.status)
    .all();
  for (const { jobId, status, count } of counts) {
    countsByJob.set(jobId, { ...countsByJob.get(jobId), [status]: count });
  }

  return db.select().from(schema.importJobs)
    .orderBy(desc(schema.importJobs.createdAt))
    .all()
    .map(job => toSummary(job, countsByJob.get(job.id) ?? {}));
}

// === Creating ===

function parseInput(row: unknown, rowNumber: number): RowInput {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new AppError(400, `Row ${rowNumber}: must be an object`);
  }
  // Empty CSV cells count as "not supplied"
  const supplied = Object.fromEntries(
    BOOK_TEXT_FIELDS
      .map(field => [field, (row as Record<string, unknown>)[field]] as const)
      .filter(([, value]) => value !== undefined && value !== null && !(typeof value === 'string' && !value.trim()))
  ) as Record<string, string>;

  try {
    validateBookFields(supplied);
    if (!supplied.title) throw new AppError(400, 'Title is required');
  } catch (err) {
    if (err instanceof AppError) throw new AppError(400, `Row ${rowNumber}: ${err.message}`);
    throw err;
  }
  return supplied as unknown as RowInput;
}

/** Input values always win; the lookup only fills the gaps. */
function mergeFields(input: RowInput, found?: BookLookupResult): ImportBookFields {
  return {
    title: input.title.trim(),
    author: input.author?.trim() || found?.author || '',
    year: input.year?.trim() || found?.year || null,
    country: input.country?.trim() || null,
    originalLanguage: input.originalLanguage?.trim() || found?.originalLanguage || null,
    type: input.type?.trim() || null,
    introduction: input.introduction?.trim() || null,
    coverUrl: found?.coverUrl ?? null,
  };
}

/** A near match on the title alone could be any book, so it only counts if the author was given too. */
function isConfident(confidence: LookupConfidence, input: RowInput): boolean {
  return confidence === 'exact' || (confidence === 'close' && !!input.author?.trim());
}

export function createImportJob(rows: unknown, createdBy: string): ImportJob {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new AppError(400, 'rows must be a non-empty array');
  }
  if (rows.length > MAX_ROWS) {
    throw new AppError(400, `Maximum ${MAX_ROWS} rows per import`);
  }
  const inputs = rows.map((row, i) => parseInput(row, i + 1));

  const active = db.select({ id: schema.importJobs.id }).from(schema.importJobs)
    .where(inArray(schema.importJobs.status, [...ACTIVE_STATUSES]))
    .get();
  if (active) throw new AppError(409, 'Another import is still running. Wait for it to finish or cancel it first.');

  const jobId = randomUUID();
  const now = new Date().toISOString();
  sqlite.transaction(() => {
    db.insert(schema.importJobs).values({
      id: jobId,
      status: 'pending',
      total: inputs.length,
      createdBy,
      createdAt: now,
      updatedAt: now,
    }).run();
    inputs.forEach((input, position) => {
      db.insert(schema.importJobRows).values({
        id: randomUUID(),
        jobId,
        position,
        input,
        resolved: mergeFields(input),
        candidates: [],
      }).run();
    });
  })();

  const job = getImportJob(jobId);
  startWorker();
  return job;
}

// === Reviewing ===

/**
 * True if the book already exists or an earlier row of the job will import it. Earlier rows that are
 * undecided don't count: they may never be imported. Commit re-checks everything anyway.
 */
function isDuplicate(row: RowRecord, title: string, author: string): boolean {
  if (!title || !author) return false;
  const key = bookKey(title, author);
  if (getExistingBookKeys().has(key)) return true;
  return getRows(row.jobId).some(other =>
    other.position < row.position
    && (other.status === 'matched' || other.status === 'duplicate')
    && bookKey(other.resolved.title, other.resolved.author) === key);
}

const text = (value: string | null | undefined) => value?.trim() || null;

/** Checks and trims manually edited fields. Title and author may be empty while a row is incomplete. */
function cleanFields(fields: Partial<ImportBookFields>): Partial<ImportBookFields> {
  const cleaned: Record<string, string | null> = {};
  const toValidate: Record<string, string | undefined> = {};
  for (const field of BOOK_TEXT_FIELDS) {
    const value = fields[field];
    if (value === undefined) continue;
    if (value !== null && typeof value !== 'string') throw new AppError(400, `${field} must be a string`);
    const required = field === 'title' || field === 'author';
    cleaned[field] = text(value) ?? (required ? '' : null);
    toValidate[field] = text(value) ?? undefined;
  }
  validateBookFields(toValidate);

  if (fields.coverUrl !== undefined) {
    if (fields.coverUrl && !isValidCoverUrl(fields.coverUrl)) {
      throw new AppError(400, 'Cover URL must be an Open Library cover');
    }
    cleaned.coverUrl = fields.coverUrl || null;
  }
  return cleaned as Partial<ImportBookFields>;
}

export function updateImportRow(jobId: string, rowId: string, update: RowUpdate): ImportJobRow {
  const job = getRecord(jobId);
  if (job.status !== 'review') throw new AppError(409, 'Rows can only be changed while the import is in review');

  const row = db.select().from(schema.importJobRows)
    .where(and(eq(schema.importJobRows.id, rowId), eq(schema.importJobRows.jobId, jobId)))
    .get();
  if (!row) throw new AppError(404, 'Import row not found');

  let resolved = row.resolved;
  let confidence = row.confidence;

  if (update.candidateIndex !== undefined) {
    const candidate = Number.isInteger(update.candidateIndex) ? row.candidates[update.candidateIndex] : undefined;
    if (!candidate) throw new AppError(400, 'Unknown candidate');
    // The candidate decides which book this is; for the other details the uploaded values still win
    resolved = {
      ...resolved,
      title: candidate.title,
      author: candidate.author,
      year: text(row.input.year) ?? candidate.year,
      originalLanguage: text(row.input.originalLanguage) ?? candidate.originalLanguage,
      coverUrl: candidate.coverUrl,
    };
    confidence = candidate.confidence;
  }
  resolved = { ...resolved, ...cleanFields(update.fields) };

  // Un-skipping a row whose lookup guess nobody confirmed must not confirm it
  const onlyUnskips = row.status === 'skipped' && update.skip === false
    && update.candidateIndex === undefined && Object.keys(update.fields).length === 0;
  const isUnconfirmedGuess = row.confidence !== null && !isConfident(row.confidence, row.input)
    && isDeepStrictEqual(row.resolved, mergeFields(row.input, row.candidates[0]));

  let status: ImportRowStatus;
  if (update.skip) status = 'skipped';
  else if (onlyUnskips && isUnconfirmedGuess) status = 'ambiguous';
  else if (isDuplicate(row, resolved.title, resolved.author)) status = 'duplicate';
  else if (resolved.title && resolved.author) status = 'matched';
  else status = 'not_found';

  const updated = db.update(schema.importJobRows)
    .set({ resolved, confidence, status, message: null })
    .where(eq(schema.importJobRows.id, rowId))
    .returning()
    .get();
  touchJob(jobId);
  return toRow(updated);
}

function touchJob(jobId: string, changes: Partial<Pick<JobRecord, 'status' | 'processed'>> = {}) {
  db.update(schema.importJobs)
    .set({ ...changes, updatedAt: new Date().toISOString() })
    .where(eq(schema.importJobs.id, jobId))
    .run();
}

function setRow(rowId: string, changes: Partial<Omit<RowRecord, 'id' | 'jobId'>>) {
  db.update(schema.importJobRows).set(changes).where(eq(schema.importJobRows.id, rowId)).run();
}

export function commitImportJob(jobId: string, userId: string): ImportJobCommitResult {
  return sqlite.transaction((): ImportJobCommitResult => {
    if (getRecord(jobId).status !== 'review') {
      throw new AppError(409, 'Only an import that is in review can be committed');
    }

    const result: ImportJobCommitResult = { imported: 0, skipped: 0, errors: [] };
    const existing = getExistingBookKeys();
    const now = new Date().toISOString();

    for (const row of getRows(jobId)) {
      if (row.status === 'error') {
        result.errors.push({ row: row.position + 1, error: row.message ?? 'Lookup failed' });
        continue;
      }
      if (row.status !== 'matched') {
        result.skipped++;
        continue;
      }

      const { resolved } = row;
      const key = bookKey(resolved.title, resolved.author);
      if (existing.has(key)) {
        setRow(row.id, { status: 'duplicate' });
        result.skipped++;
        continue;
      }

      try {
        db.insert(schema.books).values({
          id: randomUUID(),
          ...resolved,
          addedBy: userId,
          createdAt: now,
          updatedAt: now,
        }).run();
      } catch (err) {
        console.error(`Import job ${jobId}: could not insert row ${row.position + 1}:`, err);
        const error = 'Could not save this book';
        setRow(row.id, { status: 'error', message: error });
        result.errors.push({ row: row.position + 1, error });
        continue;
      }
      existing.add(key);
      setRow(row.id, { status: 'imported' });
      result.imported++;
    }

    touchJob(jobId, { status: 'committed' });
    return result;
  })();
}

/** Cancels a job that is still being looked up; deletes any other job. */
export function removeImportJob(jobId: string): void {
  const job = getRecord(jobId);
  if (job.status === 'pending' || job.status === 'running') {
    // The worker re-reads the status after every wait, so it stops by itself
    touchJob(jobId, { status: 'cancelled' });
    return;
  }
  db.delete(schema.importJobs).where(eq(schema.importJobs.id, jobId)).run();
}

// === Worker ===

let workerRunning = false;

/** Picks up jobs that were interrupted by a restart. Call once at startup. */
export function resumeImportJobs(): void {
  startWorker();
}

function startWorker(): void {
  if (workerRunning) return;
  workerRunning = true;
  runWorker()
    .catch(err => console.error('Import worker stopped unexpectedly:', err))
    .finally(() => { workerRunning = false; });
}

async function runWorker(): Promise<void> {
  for (;;) {
    // Let the request that started the job finish first
    await nextTick();
    const job = db.select().from(schema.importJobs)
      .where(inArray(schema.importJobs.status, [...ACTIVE_STATUSES]))
      .orderBy(asc(schema.importJobs.createdAt))
      .get();
    if (!job) return;

    try {
      await processJob(job.id);
    } catch (err) {
      console.error(`Import job ${job.id} failed:`, err);
      touchJob(job.id, { status: 'failed' });
    }
  }
}

function nextTick(): Promise<void> {
  return new Promise(resolve => { setImmediate(resolve); });
}

function isRunning(jobId: string): boolean {
  const job = db.select({ status: schema.importJobs.status }).from(schema.importJobs)
    .where(eq(schema.importJobs.id, jobId))
    .get();
  return job?.status === 'running';
}

async function processJob(jobId: string): Promise<void> {
  touchJob(jobId, { status: 'running' });

  for (const row of getRows(jobId).filter(r => r.status === 'pending')) {
    await nextTick();
    if (!isRunning(jobId)) return;

    const outcome = await resolveRow(row);
    if (!outcome || !isRunning(jobId)) return;

    sqlite.transaction(() => {
      setRow(row.id, outcome);
      db.update(schema.importJobs)
        .set({ processed: sql`${schema.importJobs.processed} + 1`, updatedAt: new Date().toISOString() })
        .where(eq(schema.importJobs.id, jobId))
        .run();
    })();
  }

  if (isRunning(jobId)) touchJob(jobId, { status: 'review' });
}

type RowOutcome = Partial<Pick<RowRecord, 'resolved' | 'status' | 'confidence' | 'candidates' | 'message'>>;

/** Decides what to do with one row. Returns null if the job was cancelled in the meantime. */
async function resolveRow(row: RowRecord): Promise<RowOutcome | null> {
  const { title, author } = row.resolved;
  if (isDuplicate(row, title, author)) return { status: 'duplicate' };

  let results: BookLookupResult[];
  for (let attempt = 1; ; attempt++) {
    setRow(row.id, { attempts: row.attempts + attempt });
    try {
      results = await lookupBook(title, author || undefined);
      break;
    } catch (err) {
      if (!(err instanceof OpenLibraryError)) throw err;
      if (!err.retryable || row.attempts + attempt >= MAX_ATTEMPTS) {
        // A row that names both title and author is complete enough to import as it is
        if (title && author) {
          return { status: 'matched', confidence: null, message: 'Lookup unavailable; imported without extra details' };
        }
        return { status: 'error', message: err.message };
      }
      await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1));
      if (!isRunning(row.jobId)) return null;
    }
  }

  const top = results[0];
  if (!top) return { status: title && author ? 'matched' : 'not_found' };

  const candidates = results.slice(0, MAX_ROW_CANDIDATES);
  const resolved = mergeFields(row.input, top);
  const outcome = { resolved, candidates, confidence: top.confidence };

  if (!isConfident(top.confidence, row.input)) return { ...outcome, status: 'ambiguous' };
  // A title-only row can turn out to be a book we already have
  return { ...outcome, status: isDuplicate(row, resolved.title, resolved.author) ? 'duplicate' : 'matched' };
}
