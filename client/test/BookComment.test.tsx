import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BookCommentResponse } from '@readingcircle/shared';
import '../src/i18n';
import { BookComment } from '../src/pages/book/BookComment';

const comment: BookCommentResponse = {
  id: 'c1', bookId: 'b1', userId: 'u1', username: 'Mila', content: 'Loved the ending', createdAt: '2026-03-05T19:30:00.000Z', updatedAt: null,
};

function serve(status = 200, body: unknown = { ok: true }) {
  const requests: { url: string; method?: string; body?: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body as string) : undefined });
    return new Response(JSON.stringify(body), { status });
  }));
  return requests;
}

describe('a comment on a book', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers nothing to a reader who did not write it', () => {
    render(<BookComment comment={comment} canEdit={false} canDelete={false} onChanged={() => {}} />);
    expect(screen.getByText('Loved the ending')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/edited/)).toBeNull();
  });

  it('says so when it was changed afterwards', () => {
    render(<BookComment comment={{ ...comment, updatedAt: '2026-03-06T08:00:00.000Z' }} canEdit={false} canDelete={false} onChanged={() => {}} />);
    expect(screen.getByText(/edited/)).toBeTruthy();
  });

  it('can be changed by its author', async () => {
    const user = userEvent.setup();
    const requests = serve();
    const onChanged = vi.fn();
    render(<BookComment comment={comment} canEdit canDelete onChanged={onChanged} />);

    await user.click(screen.getByRole('button', { name: 'Edit comment' }));
    const field = screen.getByRole('textbox', { name: 'Edit comment' });
    await user.clear(field);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(field, 'Loved the beginning');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(requests).toEqual([{ url: '/api/books/b1/comments/c1', method: 'PUT', body: { content: 'Loved the beginning' } }]);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps the text being written when saving fails', async () => {
    const user = userEvent.setup();
    serve(403, { error: 'You can only edit your own comments' });
    const onChanged = vi.fn();
    render(<BookComment comment={comment} canEdit canDelete onChanged={onChanged} />);

    await user.click(screen.getByRole('button', { name: 'Edit comment' }));
    await user.type(screen.getByRole('textbox'), '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect((await screen.findByRole('alert')).textContent).toBe('You can only edit your own comments');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Loved the ending!');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('is deleted only after confirming', async () => {
    const user = userEvent.setup();
    const requests = serve();
    const onChanged = vi.fn();
    // An admin who is not the author can delete, not edit
    render(<BookComment comment={comment} canEdit={false} canDelete onChanged={onChanged} />);
    expect(screen.queryByRole('button', { name: 'Edit comment' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Delete comment' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this comment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep comment' }));
    expect(requests).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Delete comment' }));
    await user.click(within(dialog).getByRole('button', { name: 'Delete comment' }));
    expect(requests).toEqual([{ url: '/api/books/b1/comments/c1', method: 'DELETE', body: undefined }]);
    expect(onChanged).toHaveBeenCalledOnce();
  });
});
