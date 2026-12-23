import { BOOK_TYPES, USERNAME_REQUIREMENTS } from '@readingcircle/shared';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email) && email.length <= 254;
}

export function isValidUsername(username: string): boolean {
  const trimmed = username.trim();
  return (
    trimmed.length >= USERNAME_REQUIREMENTS.minLength &&
    trimmed.length <= USERNAME_REQUIREMENTS.maxLength &&
    USERNAME_REQUIREMENTS.pattern.test(trimmed)
  );
}

export function isValidStringField(value: string, maxLength: number): boolean {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

const VALID_AVAILABILITY = ['available', 'not_available', 'maybe', 'no_response'] as const;

export function isValidAvailability(value: string): boolean {
  return (VALID_AVAILABILITY as readonly string[]).includes(value);
}

export function isValidBookType(value: string): boolean {
  return (BOOK_TYPES as readonly string[]).includes(value);
}

/** A string with something in it. Request bodies are untyped JSON, so this must be checked. */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

export function isValidIsoDate(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.length <= 50 &&
    /^\d{4}-\d{2}-\d{2}/.test(value) &&
    !isNaN(Date.parse(value))
  );
}
