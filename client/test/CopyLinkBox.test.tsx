import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { CopyLinkBox } from '../src/pages/admin/CopyLinkBox';

describe('a link to pass on', () => {
  const url = 'https://books.example/join/abc';

  it('is copied with the button', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<CopyLinkBox url={url} note="Send this link" label="Invitation link" />);
    expect((screen.getByLabelText('Invitation link') as HTMLInputElement).value).toBe(url);
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await navigator.clipboard.readText()).toBe(url);
    expect(screen.getByRole('button').textContent).toBe('Copied');

    // A new link has not been copied yet
    rerender(<CopyLinkBox url={`${url}2`} note="Send this link" label="Invitation link" />);
    expect(screen.getByRole('button').textContent).toBe('Copy link');
  });

  it('falls back to selecting the text where the clipboard is not available', async () => {
    const user = userEvent.setup();
    render(<CopyLinkBox url={url} note="The email could not be sent" label="Invitation link" alert />);
    expect(screen.getByRole('alert').textContent).toBe('The email could not be sent');

    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Not allowed'));
    document.execCommand = vi.fn(() => true);
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(screen.getByRole('button').textContent).toBe('Copied');
  });
});
