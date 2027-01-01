import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import '../src/i18n';
import { PastTop5Section } from '../src/pages/admin/PastTop5Section';

afterEach(() => vi.unstubAllGlobals());

it('sorts out names, titles and the meet before it imports Top 5 lists', async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  const meet = (id: string, bookId: string, title: string, selectedDate: string) =>
    ({ id, phase: 'completed', selectedBookId: bookId, selectedBookTitle: title, selectedDate, createdAt: selectedDate, label: `${title} by Mila` });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.startsWith('/api/users')) return json([{ id: 'u1', username: 'Mila' }, { id: 'u2', username: 'Bram' }]);
    if (url === '/api/books') return json([{ id: 'b1', title: 'Emma', author: 'Jane Austen' }, { id: 'b2', title: 'Stoner', author: 'John Williams' }, { id: 'b3', title: 'Unread', author: 'X' }]);
    if (url === '/api/meets') return json([meet('m1', 'b1', 'Emma', '2019-03-12T12:00:00.000Z'), meet('m2', 'b2', 'Stoner', '2020-03-12T12:00:00.000Z')]);
    sent.push(JSON.parse(init.body as string));
    return json({ imported: 2, membersAdded: 1, errors: [{ row: 1, error: 'already there' }] });
  }));
  render(<MemoryRouter><PastTop5Section /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText('Your Top 5 lists'), {
    target: { value: 'date;member;1;2;3\n;mila;Stoner;Emma;\n12-3-2019;Mila;Emma;;\n12-3-2019;Piet;Stonr;Unread;Emma\n12-3-2019;mila;Stoner;;' },
  });
  await user.click(screen.getByRole('button', { name: 'Check the lists' }));
  await screen.findByText('4 Top 5 lists');
  // Lists without a date start at the latest meet
  expect((screen.getByLabelText('Lists without a date or meet') as HTMLSelectElement).value).toBe('m2');
  // The circle hasn't read it, so it can't be chosen either
  expect(within(screen.getByLabelText('Unread')).queryByText(/Unread — X/)).toBeNull();

  await user.selectOptions(screen.getByLabelText('Piet'), 'Former member, without an account');
  await user.selectOptions(screen.getByLabelText('Stonr'), 'Stoner — John Williams');
  await user.selectOptions(screen.getByLabelText('Unread'), 'Leave this book out');
  expect(screen.getAllByText('This member has two lists for this meet; leave one out')).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Leave out list 4' }));
  await user.click(screen.getByRole('button', { name: 'Import 3 Top 5 lists' }));
  const dialog = screen.getByRole('dialog', { name: 'Import 3 Top 5 lists?' });
  within(dialog).getByText('If a member already has a list for the same meet, that one stays.');
  expect(sent).toEqual([]);
  await user.click(within(dialog).getByRole('button', { name: 'Import 3 Top 5 lists' }));

  expect(sent).toEqual([{ replace: false, lists: [
    { meetId: 'm2', userId: 'u1', entries: [{ bookId: 'b2', rank: 1 }, { bookId: 'b1', rank: 2 }] },
    { meetId: 'm1', userId: 'u1', entries: [{ bookId: 'b1', rank: 1 }] },
    { meetId: 'm1', member: 'Piet', formerMember: true, entries: [{ bookId: 'b2', rank: 1 }, { bookId: 'b1', rank: 3 }] },
  ] }]);
  await screen.findByText('List 1: this member already has a Top 5 for this meet');
});
