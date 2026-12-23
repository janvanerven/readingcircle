import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { AuthProvider } from '../src/lib/auth';
import { setAccessToken } from '../src/lib/api';

const member = { id: 'u1', username: 'Mila', email: 'mila@example.com', isAdmin: false, isTemporary: false, locale: 'en' };

/** The app at an address, against a server that knows only the session calls. */
function open(path: string, { session }: { session: boolean }) {
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    requests.push(url);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url === '/api/auth/refresh') {
      return session ? json(200, { accessToken: 'token', user: member }) : json(401, { error: 'No refresh token' });
    }
    if (url === '/api/auth/login') {
      const { password } = JSON.parse(init.body as string);
      return password === 'right' ? json(200, { accessToken: 'token', user: member }) : json(401, { error: 'Invalid username or password' });
    }
    return json(404, { error: 'Not found' });
  }));
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  return requests;
}

describe('the app', () => {
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
  });

  it('shows a page for an address that leads nowhere', async () => {
    open('/no/such/page', { session: true });
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/');
  });

  it('asks a visitor to log in, and then goes where they were headed', async () => {
    const user = userEvent.setup();
    open('/no/such/page', { session: false });

    await user.type(await screen.findByLabelText('Username'), 'Mila');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Invalid username or password')).toBeTruthy();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'right');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('takes the language of the account', async () => {
    member.locale = 'nl';
    try {
      open('/no/such/page', { session: true });
      expect(await screen.findByRole('heading', { name: 'Pagina niet gevonden' })).toBeTruthy();
      expect(localStorage.getItem('locale')).toBe('nl');
    } finally {
      member.locale = 'en';
    }
  });
});
