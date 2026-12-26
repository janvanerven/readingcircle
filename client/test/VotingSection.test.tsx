import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { VotingSection } from '../src/pages/meet/VotingSection';

const meet = {
  id: 'm1',
  phase: 'voting',
  selectedBookId: null,
  votingPointsRevealed: false,
  candidates: [{ id: 'c1', bookId: 'b1', bookTitle: 'Emma' }, { id: 'c2', bookId: 'b2', bookTitle: 'Dune' }],
  voteStatus: [
    { userId: 'u1', username: 'Ann', hasVoted: true },
    { userId: 'u2', username: 'Bo', hasVoted: false },
    { userId: 'u3', username: 'Cy', hasVoted: false },
  ],
  myVotes: [],
} as unknown as MeetDetailResponse;

let requests: string[];

beforeEach(() => {
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    requests.push(`${init.method} ${url}`);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('revealing the scores', () => {
  it('first says what it means and who has not voted', async () => {
    const user = userEvent.setup();
    render(<VotingSection meet={meet} onUpdate={vi.fn()} isHostOrAdmin />);

    await user.click(screen.getByRole('button', { name: 'Reveal scores' }));
    screen.getByText('Not voted yet: Bo, Cy');
    screen.getByText(/This closes the voting/);
    await user.click(screen.getByRole('button', { name: 'Keep voting open' }));
    expect(requests).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Reveal scores' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Reveal the scores?' })).getByRole('button', { name: 'Reveal scores' }));
    expect(requests).toEqual(['POST /api/meets/m1/votes/reveal']);
  });
});

describe('resetting the voting', () => {
  const revealed = { ...meet, votingPointsRevealed: true };

  it('is offered after the reveal, also once a book is chosen, and asks first', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    render(<VotingSection meet={{ ...revealed, selectedBookId: 'b1' }} onUpdate={onUpdate} isHostOrAdmin />);

    await user.click(screen.getByRole('button', { name: 'Reset voting' }));
    expect(requests).toEqual([]);
    const dialog = within(screen.getByRole('dialog', { name: 'Reset the voting?' }));
    dialog.getByText(/You can’t undo this/);
    await user.click(dialog.getByRole('button', { name: 'Reset voting' }));
    expect(requests).toEqual(['POST /api/meets/m1/votes/reset']);
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('stays open and says why when the server refuses', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Voting can only be reset during the voting phase' }), { status: 400 })));
    render(<VotingSection meet={revealed} onUpdate={vi.fn()} isHostOrAdmin />);

    await user.click(screen.getByRole('button', { name: 'Reset voting' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Reset voting' }));
    expect((await dialog.findByRole('alert')).textContent).toBe('Voting can only be reset during the voting phase');
  });

  it('is not offered to other members', () => {
    render(<VotingSection meet={revealed} onUpdate={vi.fn()} isHostOrAdmin={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
