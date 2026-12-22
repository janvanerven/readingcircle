import { AppError } from '../middleware/error';
import { db, schema } from '../db';
import { isOptionalString, isValidBookType, isValidStringField } from '../utils/validation';

export const BOOK_TEXT_FIELDS = ['title', 'author', 'year', 'country', 'originalLanguage', 'type', 'introduction'] as const;

const COVER_URL_PREFIX = 'https://covers.openlibrary.org/';

export function assertStringFields(body: Record<string, unknown>) {
  for (const field of BOOK_TEXT_FIELDS) {
    if (!isOptionalString(body[field])) {
      throw new AppError(400, `${field} must be a string`);
    }
  }
}

// Key used to detect duplicate books on import
export function bookKey(title: string, author: string): string {
  return [title, author]
    .map(s => s.trim().toLowerCase().replace(/\s+/g, ' '))
    .join('\u0000');
}

export function getExistingBookKeys(): Set<string> {
  return new Set(
    db.select({ title: schema.books.title, author: schema.books.author })
      .from(schema.books)
      .all()
      .map(b => bookKey(b.title, b.author))
  );
}

export function validateBookFields(body: Record<string, string | undefined>) {
  assertStringFields(body);
  const { title, author, year, country, originalLanguage, type, introduction } = body;

  if (title !== undefined && !isValidStringField(title, 500)) {
    throw new AppError(400, 'Title must be between 1 and 500 characters');
  }
  if (author !== undefined && !isValidStringField(author, 200)) {
    throw new AppError(400, 'Author must be between 1 and 200 characters');
  }
  if (year && year.length > 30) {
    throw new AppError(400, 'Year must be under 30 characters');
  }
  if (country && country.length > 50) {
    throw new AppError(400, 'Country must be under 50 characters');
  }
  if (originalLanguage && originalLanguage.length > 50) {
    throw new AppError(400, 'Original language must be under 50 characters');
  }
  if (type && !isValidBookType(type)) {
    throw new AppError(400, 'Invalid book type');
  }
  if (introduction && introduction.length > 5000) {
    throw new AppError(400, 'Introduction must be under 5000 characters');
  }
}

/** Only Open Library covers are accepted: other hosts are blocked by the CSP anyway. */
export function isValidCoverUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 500 && value.startsWith(COVER_URL_PREFIX);
}
