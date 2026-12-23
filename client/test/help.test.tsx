import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import en from '../src/i18n/en.json';
import { AuthProvider } from '../src/lib/auth';
import { setAccessToken } from '../src/lib/api';
import { HELP_SECTIONS, helpSectionFor } from '../src/lib/help';

/** The app at an address, for a member or an admin; every other request finds nothing. */
function open(path: string, isAdmin = false) {
  const user = { id: 'u1', username: 'Mila', email: 'mila@example.com', isAdmin, isTemporary: false, locale: 'en' };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/auth/refresh'
    ? new Response(JSON.stringify({ accessToken: 'token', user }), { status: 200 })
    : new Response(JSON.stringify({ error: 'Not found' }), { status: 404 })));
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

describe('help', () => {
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
  });

  it('has a title, an introduction and every step of each tutorial', () => {
    const texts: Record<string, string> = en;
    const missing = HELP_SECTIONS.flatMap(section => [
      `help.${section.id}.title`,
      `help.${section.id}.intro`,
      ...Array.from({ length: section.steps }, (_, index) => `help.${section.id}.step${index + 1}`),
    ]).filter(key => !texts[key]);
    expect(missing).toEqual([]);
    // And no step is written that the page would not show
    const shown = new Set(HELP_SECTIONS.flatMap(section => Array.from({ length: section.steps }, (_, index) => `help.${section.id}.step${index + 1}`)));
    expect(Object.keys(texts).filter(key => /^help\.\w+\.step\d+$/.test(key) && !shown.has(key))).toEqual([]);
  });

  it('knows which tutorial belongs to which page', () => {
    expect(['/', '/books', '/books/b1', '/meets', '/meets/m1', '/members', '/members/u2', '/stats', '/settings', '/admin', '/help', '/nowhere'].map(helpSectionFor))
      .toEqual(['home', 'books', 'book', 'meets', 'meet', 'members', 'members', 'stats', 'settings', 'admin', undefined, undefined]);
    expect(HELP_SECTIONS.map(section => section.id)).toEqual(expect.arrayContaining(['home', 'books', 'book', 'meets', 'meet', 'members', 'settings', 'admin']));
  });

  it('opens at the tutorial for the page the reader came from', async () => {
    open('/help#meet');
    const tutorial = await screen.findByRole('region', { name: 'A meet’s page' });
    expect(within(tutorial).getByText('You were here')).toBeTruthy();
    expect(within(tutorial).getByText(/share out 15 points/)).toBeTruthy();
    expect(within(tutorial).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getAllByText('You were here')).toHaveLength(1);
    // A page about one meet has no address to link to; the list of meets does
    expect(within(tutorial).queryByRole('link')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Meets' })).getByRole('link', { name: /Open Meets/ }).getAttribute('href')).toBe('/meets');
  });

  it('keeps the admin tutorial for admins', async () => {
    open('/help');
    await screen.findByRole('region', { name: 'Home' });
    expect(screen.queryByRole('region', { name: 'Admin' })).toBeNull();
    expect(screen.queryByText(/^help\./)).toBeNull();
  });

  it('shows admins theirs', async () => {
    open('/help', true);
    expect(within(await screen.findByRole('region', { name: 'Admin' })).getByText('For admins')).toBeTruthy();
  });

  it('is reached from the header, for the page that is open', async () => {
    open('/settings');
    const links = await screen.findAllByRole('link', { name: 'Help' });
    expect(links[0]!.getAttribute('href')).toBe('/help#settings');
  });
});
