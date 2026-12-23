import { describe, expect, it } from 'vitest';
import i18n from '../src/i18n';
import { formatDate, formatDateTime, meetLabel, toLocalDateTimeInput, todayStamp } from '../src/lib/utils';

describe('dates', () => {
  // A local time, so the outcome does not depend on the time zone the tests run in
  const evening = new Date(2026, 2, 5, 19, 30).toISOString();

  it('are written day first', () => {
    expect(formatDate(evening)).toBe('05/03/2026');
    expect(formatDateTime(evening)).toMatch(/^Thu,? 05\/03\/2026,? 19:30$/);
  });

  it('follow the language', async () => {
    await i18n.changeLanguage('nl');
    expect(formatDate(evening)).toBe('05-03-2026');
    expect(formatDateTime(evening)).toMatch(/^do 05-03-2026,? 19:30$/);
  });

  it('are empty when there is no date', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDateTime(null)).toBe('');
  });

  it('fill a date and time field in local time', () => {
    expect(toLocalDateTimeInput(new Date(2026, 0, 9, 8, 5))).toBe('2026-01-09T08:05');
  });

  it('stamp file names with the day', () => {
    expect(todayStamp()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('the name of a meet', () => {
  it('is its book and host, or its host alone', async () => {
    expect(meetLabel({ hostUsername: 'Mila', selectedBookTitle: 'Stoner' })).toBe(i18n.t('meets.labelWithBook', { title: 'Stoner', host: 'Mila' }));
    expect(meetLabel({ hostUsername: 'Mila', selectedBookTitle: 'Stoner' })).toContain('Stoner');
    expect(meetLabel({ hostUsername: 'Mila', selectedBookTitle: null })).toBe(i18n.t('meets.labelNoBook', { host: 'Mila' }));
    const english = meetLabel({ hostUsername: 'Mila', selectedBookTitle: null });
    await i18n.changeLanguage('nl');
    expect(meetLabel({ hostUsername: 'Mila', selectedBookTitle: null })).not.toBe(english);
  });
});
