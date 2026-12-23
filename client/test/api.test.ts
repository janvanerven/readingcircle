import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, setAccessToken, setOnAuthError } from '../src/lib/api';

type Reply = { status: number; body?: unknown };

/** Answers each request with the next reply queued for its path. */
function serve(replies: Record<string, Reply[]>) {
  const calls: { path: string; authorization: string | undefined }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace('/api', '');
    calls.push({ path, authorization: (init.headers as Record<string, string> | undefined)?.Authorization });
    const reply = replies[path]?.shift();
    if (!reply) throw new Error(`Unexpected request to ${path}`);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  }));
  return calls;
}

describe('api', () => {
  const loggedOut = vi.fn();

  beforeEach(() => {
    setAccessToken('old-token');
    setOnAuthError(loggedOut);
  });
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
  });

  it('sends the access token and returns the answer', async () => {
    const calls = serve({ '/books': [{ status: 200, body: [{ id: 'b1' }] }] });
    expect(await api('/books')).toEqual([{ id: 'b1' }]);
    expect(calls).toEqual([{ path: '/books', authorization: 'Bearer old-token' }]);
  });

  it('gives the error the server sent', async () => {
    serve({ '/books': [{ status: 409, body: { error: 'This book is already on the reading list' } }] });
    const error = await api('/books', { method: 'POST' }).catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'This book is already on the reading list' });
  });

  it('renews an expired session once, also for requests made at the same time', async () => {
    const calls = serve({
      '/books': [{ status: 401 }, { status: 200, body: ['books'] }],
      '/meets': [{ status: 401 }, { status: 200, body: ['meets'] }],
      '/auth/refresh': [{ status: 200, body: { accessToken: 'new-token' } }],
    });
    expect(await Promise.all([api('/books'), api('/meets')])).toEqual([['books'], ['meets']]);
    expect(calls.filter(c => c.path === '/auth/refresh')).toHaveLength(1);
    expect(calls.slice(-2).map(c => c.authorization)).toEqual(['Bearer new-token', 'Bearer new-token']);
    expect(loggedOut).not.toHaveBeenCalled();
  });

  it('logs out when the session cannot be renewed', async () => {
    serve({ '/books': [{ status: 401 }], '/auth/refresh': [{ status: 401 }] });
    await expect(api('/books')).rejects.toMatchObject({ status: 401, message: 'Session expired' });
    expect(loggedOut).toHaveBeenCalledOnce();
  });

  it('keeps the session when renewing fails for another reason', async () => {
    serve({ '/books': [{ status: 401 }], '/auth/refresh': [{ status: 429, body: { error: 'Too many requests' } }] });
    await expect(api('/books')).rejects.toMatchObject({ status: 429, message: 'Too many requests' });
    expect(loggedOut).not.toHaveBeenCalled();
  });

  it('does not try to renew a session that was never there', async () => {
    setAccessToken(null);
    const calls = serve({ '/auth/login': [{ status: 401, body: { error: 'Invalid username or password' } }] });
    await expect(api('/auth/login', { method: 'POST' })).rejects.toMatchObject({ message: 'Invalid username or password' });
    expect(calls).toHaveLength(1);
  });
});
