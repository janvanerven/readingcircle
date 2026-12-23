import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../src/i18n';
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

/** The rows of one chart as "name value". */
async function rows(title: string) {
  const chart = await screen.findByRole('figure', { name: title });
  const names = within(chart).getAllByRole('term');
  const values = within(chart).getAllByRole('definition');
  return names.map((name, index) => `${name.textContent}${values[index]!.textContent}`);
}

/** How long each bar of one chart is, in percent of its row. */
async function bars(title: string) {
  const chart = await screen.findByRole('figure', { name: title });
  return [...chart.querySelectorAll<HTMLElement>('[data-bar]')].map(bar => ({ kind: bar.dataset.bar, length: Math.round(parseFloat(bar.style.flexBasis)) }));
}

describe('the Stats page', () => {
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives each total with a line that says how it compares', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2025, 6, 1) });
    open({
      meets: [meet('m1', 'completed', '2025-03-01'), meet('m2', 'completed', '2024-03-01'), meet('m3', 'voting', null), meet('m4', 'cancelled', '2025-05-01')],
      books: [book('b1', true, 'Ireland'), book('b2', false, null), book('b3', false, null)],
      members: [member('u1', 'Mila', 2, 1), member('u2', 'Daan', 0, 0)],
    });
    await screen.findByText('Meets held');
    const figure = (label: string) => [...screen.getByText(label).parentElement!.children].slice(1).map(line => line.textContent);
    expect(figure('Meets held')).toEqual(['2', '1 this year']);
    expect(figure('Books read')).toEqual(['1', '2 still to read']);
    expect(figure('Members')).toEqual(['2', '1 has hosted a meet']);
  });

  it('puts the finding in the heading: the busiest year, else the most-read country, else the plain title', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 1) });
    const heading = async () => (await screen.findByRole('heading', { level: 1 })).textContent;
    const view = (lists: Parameters<typeof open>[0]) => { cleanup(); open(lists); };

    view({ meets: [meet('m1', 'completed', '2024-11-02'), meet('m2', 'completed', '2025-01-15'), meet('m3', 'completed', '2025-06-20')] });
    expect(await heading()).toBe('2025 was the busiest year: 2 meets');
    view({ meets: [meet('m1', 'completed', '2025-11-02'), meet('m2', 'completed', '2026-01-15'), meet('m3', 'completed', '2026-01-20')] });
    expect(await heading()).toBe('2026 is the busiest year so far: 2 meets');
    // Two years tie, so the countries decide
    view({ meets: [meet('m1', 'completed', '2024-11-02'), meet('m2', 'completed', '2025-01-15')], books: [book('b1', true, 'Japan'), book('b2', true, 'Japan'), book('b3', true, 'Chile')] });
    expect(await heading()).toBe('Japan is the most-read country: 2 books');
    // Nothing stands out
    view({ meets: [meet('m1', 'completed', '2025-01-15')], books: [book('b1', true, 'Japan'), book('b2', true, 'Chile')] });
    expect(await heading()).toBe('Stats');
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
    // The longest bar leaves room for its number; what is not a country of its own is drawn in the neutral colour
    expect(await bars('Books read by country')).toEqual([
      { kind: 'series', length: 88 }, { kind: 'series', length: 59 }, ...Array(5).fill({ kind: 'series', length: 29 }),
      { kind: 'rest', length: 59 }, { kind: 'rest', length: 59 },
    ]);
    // No book has a language, so that chart is not shown at all
    expect(screen.queryByRole('figure', { name: 'Books read by original language' })).toBeNull();
  });

  it('says so when there is nothing to compare yet', async () => {
    open({ books: [book('b1', false, 'Ireland')], members: [member('u1', 'Mila', 0, 0)] });
    expect(await screen.findByText(/Nothing to compare yet/)).toBeTruthy();
    expect(screen.queryAllByRole('figure')).toEqual([]);
  });

  it('shows Ilse as a small portrait, as decoration only', async () => {
    open({});
    await screen.findByText('Meets held');
    const ilse = document.querySelector('img[src*="portraits/ilse"]')!;
    expect(ilse.getAttribute('alt')).toBe('');
  });

  it('writes numbers the way the language does', async () => {
    await i18n.changeLanguage('nl');
    try {
      open({ members: [member('u1', 'Mila', 0, 1140)] });
      expect(await rows('Gelezen boeken per lid')).toEqual(['Mila1.140']);
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
