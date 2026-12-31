import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { MissingDateForm } from '../src/pages/meet/MissingDateForm';

describe('the date of a completed meet that has none', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is sent on its own, as the moment the visitor picked in local time', async () => {
    const user = userEvent.setup();
    const requests: { url: string; method?: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push({ url, method: init.method, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onSaved = vi.fn();
    render(<MissingDateForm meetId="m1" onSaved={onSaved} />);

    await user.click(screen.getByRole('button', { name: 'Add the date' }));
    expect((screen.getByRole('button', { name: 'Save the date' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Date and time of the meet'), { target: { value: '2025-11-20T19:30' } });
    await user.click(screen.getByRole('button', { name: 'Save the date' }));
    // It cannot be changed afterwards, so the app asks first
    expect(requests).toEqual([]);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save the date' }));

    expect(requests).toEqual([{ url: '/api/meets/m1', method: 'PUT', body: { selectedDate: new Date(2025, 10, 20, 19, 30).toISOString() } }]);
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('shows why when the server refuses', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'A completed meet can no longer be edited' }), { status: 400 })));
    const onSaved = vi.fn();
    render(<MissingDateForm meetId="m1" onSaved={onSaved} />);

    await user.click(screen.getByRole('button', { name: 'Add the date' }));
    fireEvent.change(screen.getByLabelText('Date and time of the meet'), { target: { value: '2025-11-20T19:30' } });
    await user.click(screen.getByRole('button', { name: 'Save the date' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save the date' }));

    expect((await screen.findByRole('alert')).textContent).toBe('A completed meet can no longer be edited');
    expect(onSaved).not.toHaveBeenCalled();
  });
});
