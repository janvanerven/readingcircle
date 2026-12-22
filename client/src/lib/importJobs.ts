import { api, ApiError } from './api';
import type { ImportJob, ImportJobSummary, ImportJobStatus, ImportRowStatus } from '@readingcircle/shared';

export const MAX_IMPORT_ROWS = 500;

export interface ImportInputRow {
  title: string;
  author?: string;
  year?: string;
  country?: string;
  originalLanguage?: string;
  type?: string;
  introduction?: string;
}

/** Turns parsed CSV records (lower-cased headers) into import rows, leaving out empty fields. */
export function rowsFromRecords(records: Record<string, string>[]): ImportInputRow[] {
  return records.filter(r => r['title']).map(r => {
    const row: ImportInputRow = { title: r['title']! };
    for (const key of ['author', 'year', 'country', 'originalLanguage', 'type', 'introduction'] as const) {
      const value = r[key.toLowerCase()];
      if (value) row[key] = value;
    }
    return row;
  });
}

/** One book per line, as "Title" or "Title; Author". */
export function rowsFromLines(text: string): ImportInputRow[] {
  return text.split(/\r?\n/).flatMap(line => {
    const [title = '', ...rest] = line.split(';');
    const author = rest.join(';').trim();
    if (!title.trim()) return [];
    return [author ? { title: title.trim(), author } : { title: title.trim() }];
  });
}

export function isProcessing(status: ImportJobStatus): boolean {
  return status === 'pending' || status === 'running';
}

export const ATTENTION_STATUSES: ImportRowStatus[] = ['ambiguous', 'not_found', 'error'];

/** The job an admin still has to act on, if there is one. */
export async function findActiveJob(signal?: AbortSignal): Promise<ImportJob | null> {
  const jobs = await api<ImportJobSummary[]>('/import-jobs', { signal });
  const active = jobs.find(j => isProcessing(j.status) || j.status === 'review');
  return active ? api<ImportJob>(`/import-jobs/${active.id}`, { signal }) : null;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}
