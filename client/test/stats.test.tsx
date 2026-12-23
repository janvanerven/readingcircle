import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { setAccessToken } from '../src/lib/api';
import { StatsPage } from '../src/pages/StatsPage';

const meet = (id: string, phase: string, selectedDate: string | null) => ({ id, phase, selectedDate, hostId: 'u1', hostUsername: 'Mila' });
const book = (id: string, isRead: boolean, country: string | null, originalLanguage: string | null = null) => ({ id, title: id, author: 'A', isRead, country, originalLanguage });
const member = (id: string, username: string, hostCount: number, readBookCount: number) => ({ id, username, isAdmin: false, hostCount, readBookCount });

/** The Stats page with these lists behind it. */
function open(lists: { meets?: unknown[]; books?: unknown[]; members?: unknown[] }) {
  const answers: Record<string, unknown> = { '/api/meets': lists.meets ?? [], '/api/books': lists.books ?? [], '/api/users/profiles': lists.members ?? [] };
  setAccessToken('token');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(answers[url] ?? { error: 'Not found' }), { status: url in answers ? 200 : 404 })));
  render(<MemoryRouter><StatsPage /></MemoryRouter>);
}

/** The rows of one list as "name value". */
async function rows(title: string) {
  const section = await screen.findByRole('region', { name: title });
  return within(section).getAllByRole('listitem').map(row => row.textContent);
}

describe('the Stats page', () => {
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
  });

  it('counts the meets held, the books read and still to read, and the members', async () => {
    open({
      meets: [meet('m1', 'completed', '2025-03-01'), meet('m2', 'voting', null), meet('m3', 'cancelled', '2025-05-01')],
      books: [book('b1', true, 'Ireland'), book('b2', false, null), book('b3', false, null)],
      members: [member('u1', 'Mila', 1, 1), member('u2', 'Daan', 0, 0)],
    });
    await screen.findByText('Meets held');
    const tile = (label: string) => screen.getByText(label).previousElementSibling!.textContent;
    expect([tile('Meets held'), tile('Books read'), tile('Still to read'), tile('Members')]).toEqual(['1', '1', '2', '2']);
  });

  it('lists the meets per year, also a year without one, and says which meets have no date', async () => {
    open({ meets: [meet('m1', 'completed', '2023-11-02'), meet('m2', 'completed', '2025-01-15'), meet('m3', 'completed', '2025-06-20'), meet('m4', 'completed', null), meet('m5', 'voting', '2026-01-01')] });
    expect(await rows('Meets per year')).toEqual(['20231', '20240', '20252']);
    expect(screen.getByText('1 completed meet has no date and is not in this list.')).toBeTruthy();
  });

  it('ranks hosts and readers, most first, and leaves out members with none', async () => {
    open({ members: [member('u1', 'Mila', 2, 5), member('u2', 'Daan', 4, 0), member('u3', 'Noor', 0, 7)] });
    expect(await rows('Meets hosted')).toEqual(['Daan4', 'Mila2']);
    expect(await rows('Books read per member')).toEqual(['Noor7', 'Mila5']);
    expect(screen.getByRole('link', { name: 'Noor' }).getAttribute('href')).toBe('/members/u3');
  });

  it('groups the books read by country, folds a long tail into Other and counts the ones without a country apart', async () => {
    const countries = ['Ireland', 'Ireland', 'Ireland', 'Japan', 'Japan', 'Chile', 'Ghana', 'India', 'Italy', 'Kenya', 'Norway', 'Peru'];
    open({ books: [...countries.map((country, index) => book(`b${index}`, true, country)), book('none', true, null), book('blank', true, '  '), book('unread', false, 'Ireland')] });
    expect(await rows('Books read by country'))
      .toEqual(['Ireland3', 'Japan2', 'Chile1', 'Ghana1', 'India1', 'Italy1', 'Kenya1', 'Other2', 'Not recorded2']);
    // No book has a language, so that list is not shown at all
    expect(screen.queryByRole('region', { name: 'Books read by original language' })).toBeNull();
  });

  it('says so when there is nothing to compare yet', async () => {
    open({ books: [book('b1', false, 'Ireland')], members: [member('u1', 'Mila', 0, 0)] });
    expect(await screen.findByText(/Nothing to compare yet/)).toBeTruthy();
    expect(screen.queryAllByRole('region')).toEqual([]);
  });

  it('shows Ilse as decoration only', async () => {
    open({});
    await screen.findByText('Meets held');
    const ilse = document.querySelector('img[src*="ilse"]')!;
    expect(ilse.getAttribute('alt')).toBe('');
  });
});
