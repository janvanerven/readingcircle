import { describe, expect, it } from 'vitest';
import { validatePassword } from '../src/utils/password';
import { isValidIsoDate } from '../src/utils/validation';

describe('validatePassword', () => {
  it('accepts a password that meets every rule', () => {
    expect(validatePassword('Passw0rd!')).toBeNull();
  });

  it.each([
    ['Pa0!', 'at least 8 characters'],
    ['passw0rd!', 'uppercase'],
    ['PASSW0RD!', 'lowercase'],
    ['Password!', 'number'],
    ['Passw0rdd', 'special character'],
  ])('rejects %s', (password, reason) => {
    expect(validatePassword(password)).toContain(reason);
  });

  it('limits the length in bytes, not characters', () => {
    expect(validatePassword('Aa1!' + 'é'.repeat(35))).toContain('at most 72 bytes');
  });
});

describe('isValidIsoDate', () => {
  it.each(['2026-03-04', '2026-03-04T19:30', '2026-03-04T19:30:00.000Z'])('accepts %s', value => {
    expect(isValidIsoDate(value)).toBe(true);
  });

  it.each(['04-03-2026', 'March 4, 2026', '2026-13-01', '', `2026-03-04${'0'.repeat(50)}`, 20260304, null])(
    'rejects %s', value => {
      expect(isValidIsoDate(value)).toBe(false);
    });
});
