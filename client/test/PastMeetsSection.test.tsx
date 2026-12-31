import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { PastMeetsSection } from '../src/pages/admin/PastMeetsSection';

afterEach(() => vi.unstubAllGlobals());

describe('importing past meets', () => {
  it('sorts out unknown names with the reader before sending anything', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (url.startsWith('/api/users')) return json([{ id: 'u1', username: 'Mila' }, { id: 'u2', username: 'Bram' }]);
      if (url === '/api/books') return json([{ id: 'b1', title: 'Emma', author: 'Jane Austen' }]);
      sent.push(JSON.parse(init.body as string));
      return json({ imported: 3, booksAdded: 1, hostsAdded: 1, errors: [{ row: 1, error: 'already imported' }] });
    }));
    render(<MemoryRouter><PastMeetsSection /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Your list, one meet per line'), {
      target: { value: 'date;host;book\n12-3-2019;mila;Emma\nspring 2020;Piet;Stoner\n;B.;emma\n1-1-2021;Piet;Emma' },
    });
    await user.click(screen.getByRole('button', { name: 'Check the list' }));

    await screen.findByText('Your list: 4 meets');
    screen.getByText('3 lines aren’t ready. Complete them above, or they are not imported.');
    await user.selectOptions(screen.getByLabelText('Piet'), 'Former member, without an account');
    await user.selectOptions(screen.getByLabelText('B.'), 'Bram');
    await user.type(screen.getByLabelText('Author of Stoner'), 'John Williams');
    fireEvent.change(screen.getByLabelText(/spring 2020/), { target: { value: '2020-04-01T19:00' } });
    await user.click(screen.getByRole('button', { name: 'Leave out line 1' }));
    expect(sent).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Import 3 meets' }));
    const dialog = screen.getByRole('dialog', { name: 'Import 3 past meets?' });
    within(dialog).getByText('No email goes out.');
    within(dialog).getByText('1 book is added to the reading list.');
    within(dialog).getByText('1 meet has no date. You can add it once, later.');
    await user.click(within(dialog).getByRole('button', { name: 'Import 3 meets' }));

    expect(sent).toEqual([{ meets: [
      { host: 'Piet', formerHost: true, book: 'Stoner', author: 'John Williams', date: new Date(2020, 3, 1, 19).toISOString() },
      { hostId: 'u2', bookId: 'b1' },
      { host: 'Piet', formerHost: true, bookId: 'b1', date: new Date(2021, 0, 1, 19).toISOString() },
    ] }]);
    // The server's first row was the second line of the list
    await screen.findByText('Row 2: this meet was already there');
  });
});
