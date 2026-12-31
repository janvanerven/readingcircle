import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { TechnicalPage } from '../src/pages/TechnicalPage';

afterEach(() => vi.unstubAllGlobals());

const status = {
  sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  previousSignIn: null,
  email: { source: 'none', environmentAvailable: false, host: '', port: 587, secure: false, user: '', hasPassword: false, from: '' },
  general: { appUrl: 'https://circle.example.com', timeZone: 'Europe/Amsterdam', remindersEnabled: true, reminderDays: 3 },
};

describe('the technical settings', () => {
  it('open with a backup code, and save the mail server after a question', async () => {
    const user = userEvent.setup();
    let signedIn = false;
    let email: Record<string, unknown> = status.email;
    const saved: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const json = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code });
      const body = init.body ? JSON.parse(init.body as string) : undefined;
      if (url.endsWith('/login')) {
        signedIn = body.code === 'GOOD';
        return signedIn ? json(200, { ok: true }) : json(400, { error: 'Wrong', code: 'WRONG_CODE' });
      }
      if (!signedIn) return json(401, { error: 'Sign in first' });
      if (init.method === 'PUT') {
        saved.push(body);
        email = { ...status.email, ...body, password: undefined, source: 'app', hasPassword: true };
      }
      return json(200, { ...status, email });
    }));
    render(<MemoryRouter><TechnicalPage /></MemoryRouter>);

    await user.type(await screen.findByLabelText('Backup code'), 'BAD');
    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    await screen.findByText(/This code is wrong, used or expired/);
    await user.clear(screen.getByLabelText('Backup code'));
    await user.type(screen.getByLabelText('Backup code'), 'GOOD');
    await user.click(screen.getByRole('button', { name: 'Open settings' }));

    await user.type(await screen.findByLabelText('Server'), 'smtp.example.com');
    await user.click(screen.getByLabelText('TLS (465)'));
    await user.type(screen.getByLabelText('Username'), 'circle');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.type(screen.getByLabelText('Sender'), 'circle@example.com');
    await user.click(screen.getByRole('button', { name: 'Save mail server' }));
    expect(saved).toEqual([]);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save mail server' }));
    expect(saved).toEqual([{ host: 'smtp.example.com', port: 465, secure: true, user: 'circle', password: 'secret', from: 'circle@example.com' }]);
    await screen.findByText(/Send a test email below/);
    screen.getByText('Set here');
  });
});
