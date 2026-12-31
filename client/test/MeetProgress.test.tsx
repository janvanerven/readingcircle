import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { MeetProgress } from '../src/components/MeetProgress';
import { VotersSection } from '../src/pages/meet/VotersSection';

const draft = {
  id: 'm1', hostId: 'u1', hostUsername: 'Ann', phase: 'draft', selectedBookId: null, selectedBookTitle: null, selectedDate: null,
  votingPointsRevealed: false, candidates: [{ id: 'c1' }, { id: 'c2' }], dateOptions: [], myVotes: [], voteStatus: [],
  emailEnabled: true, emailRecipients: 4, votingAnnounced: false, reminderDays: 3, reminders: null,
} as unknown as MeetDetailResponse;

function open(meet: MeetDetailResponse, isHostOrAdmin = true) {
  const onPhaseChange = vi.fn(async () => {});
  render(<MeetProgress meet={meet} userId="u1" isHostOrAdmin={isHostOrAdmin} onPhaseChange={onPhaseChange} onDelete={vi.fn()} />);
  return { onPhaseChange, user: userEvent.setup() };
}

describe('the next step of a meet', () => {
  it('says who gets an email before the vote starts, and asks first', async () => {
    const { onPhaseChange, user } = open(draft);
    screen.getByText('After 3 days, a reminder goes out');
    await user.click(screen.getByRole('button', { name: 'Start the vote' }));
    const dialog = screen.getByRole('dialog', { name: 'Start the vote?' });
    within(dialog).getByText('An email goes out right away, to all 4 members, you included.');
    await user.click(within(dialog).getByRole('button', { name: 'Keep it a draft' }));
    expect(onPhaseChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Start the vote' }));
    await user.click(within(dialog).getByRole('button', { name: 'Start the vote' }));
    expect(onPhaseChange).toHaveBeenCalledExactlyOnceWith('voting');
  });

  it('is honest when no email goes out', () => {
    open({ ...draft, votingAnnounced: true });
    screen.getByText(/everyone already got one/);
    open({ ...draft, emailEnabled: false, reminderDays: null });
    screen.getByText(/doesn’t send email yet/);
  });

  it('offers nothing to a member but the explanation', () => {
    open(draft, false);
    screen.getByText('Ann is choosing books and dates');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('waits for the book and the date before the reading starts', async () => {
    const voting = { ...draft, phase: 'voting', votingPointsRevealed: true } as MeetDetailResponse;
    open(voting);
    expect((screen.getByRole('button', { name: 'Start reading' }) as HTMLButtonElement).disabled).toBe(true);
    // The revealed scores close the way back
    expect(screen.queryByRole('button', { name: 'Back to draft' })).toBeNull();
  });
});

describe('reminding the voters', () => {
  it('names who gets the email, without the host', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push(`${init.method} ${url}`);
      return new Response(JSON.stringify({ sent: 1, failed: 0 }), { status: 200 });
    }));
    const user = userEvent.setup();
    const meet = {
      ...draft, phase: 'voting',
      voteStatus: [{ userId: 'u1', username: 'Ann', hasVoted: false }, { userId: 'u2', username: 'Bo', hasVoted: false }, { userId: 'u3', username: 'Cy', hasVoted: true }],
      reminders: { pending: [{ userId: 'u1', username: 'Ann', tasks: ['books'] }, { userId: 'u2', username: 'Bo', tasks: ['books', 'dates'] }], automaticAt: null, lastSentAt: null },
    } as unknown as MeetDetailResponse;
    render(<VotersSection meet={meet} userId="u1" isHostOrAdmin onUpdate={vi.fn()} />);
    screen.getByText('Still to do: vote on the books, choose dates');
    await user.click(screen.getByRole('button', { name: 'Send a reminder' }));
    const dialog = screen.getByRole('dialog', { name: 'Remind 1 member?' });
    within(dialog).getByText('An email goes out right away, to Bo.');
    expect(requests).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Send a reminder' }));
    expect(requests).toEqual(['POST /api/meets/m1/reminders']);
    await screen.findByText('Reminder sent to 1 member.');
    vi.unstubAllGlobals();
  });
});
