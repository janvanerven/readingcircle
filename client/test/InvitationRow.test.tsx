import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { InvitationResponse } from '@readingcircle/shared';
import '../src/i18n';
import { InvitationRow } from '../src/pages/admin/InvitationRow';

const day = 24 * 60 * 60 * 1000;
const invitation: InvitationResponse = {
  id: 'i1', email: 'new@example.com', invitedBy: 'u1', invitedByUsername: 'Mila', used: false,
  createdAt: new Date(Date.now() - day).toISOString(), expiresAt: new Date(Date.now() + day).toISOString(),
};

describe('a sent invitation', () => {
  it('can be sent again or withdrawn while it is open', async () => {
    const user = userEvent.setup();
    const onResend = vi.fn();
    const onWithdraw = vi.fn();
    render(<InvitationRow invitation={invitation} busy={false} onResend={onResend} onWithdraw={onWithdraw} />);
    expect(screen.getByText('Pending')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Send the invitation for new@example.com again' }));
    await user.click(screen.getByRole('button', { name: 'Withdraw the invitation for new@example.com' }));
    expect(onResend).toHaveBeenCalledWith(invitation);
    expect(onWithdraw).toHaveBeenCalledWith(invitation);
  });

  it('can still be sent again once it has expired', () => {
    render(<InvitationRow invitation={{ ...invitation, expiresAt: new Date(Date.now() - 1000).toISOString() }} busy={false} onResend={() => {}} onWithdraw={() => {}} />);
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('is settled once accepted', () => {
    render(<InvitationRow invitation={{ ...invitation, used: true }} busy={false} onResend={() => {}} onWithdraw={() => {}} />);
    expect(screen.getByText('Accepted')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('waits while another change is under way', () => {
    render(<InvitationRow invitation={invitation} busy onResend={() => {}} onWithdraw={() => {}} />);
    expect(screen.getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true);
  });
});
