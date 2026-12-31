import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { BookLookupResult } from '@readingcircle/shared';
import { BookCover } from '@/components/BookCover';
import { Button, IconButton, Input, Label, Spinner } from '@/components/ui';

const MAX_RESULTS = 5;

interface BookLookupFieldProps {
  id: string;
  title: string;
  author: string;
  onTitleChange: (title: string) => void;
  onPick: (result: BookLookupResult) => void;
}

type State =
  | { kind: 'idle' | 'loading' }
  | { kind: 'results'; results: BookLookupResult[] }
  | { kind: 'error'; rateLimited: boolean };

/** Title input with an explicit "Look up" button; no lookups happen while typing. */
export function BookLookupField({ id, title, author, onTitleChange, onPick }: BookLookupFieldProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const lookup = async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: 'loading' });
    const params = new URLSearchParams({ title: title.trim() });
    if (author.trim()) params.set('author', author.trim());
    try {
      const data = await api<{ results: BookLookupResult[] }>(`/books/lookup?${params}`, { signal: controller.signal });
      if (!controller.signal.aborted) setState({ kind: 'results', results: data.results.slice(0, MAX_RESULTS) });
    } catch (err: unknown) {
      if (!controller.signal.aborted) setState({ kind: 'error', rateLimited: err instanceof ApiError && err.status === 429 });
    }
  };

  const close = () => {
    controllerRef.current?.abort();
    setState({ kind: 'idle' });
  };

  return (
    <div>
      <Label htmlFor={id}>{t('books.titleLabel')} *</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="text"
          value={title}
          onChange={e => onTitleChange(e.target.value)}
          required
          className="min-w-0"
        />
        <Button
          onClick={lookup}
          disabled={title.trim().length < 2 || state.kind === 'loading'}
        >
          <Search />
          {t('bookLookup.button')}
        </Button>
      </div>

      <div aria-live="polite">
        {state.kind === 'loading' && <p className="mt-2 flex items-center gap-2 text-sm text-muted"><Spinner /> {t('bookLookup.searching')}</p>}
        {state.kind === 'error' && (
          <p className="text-sm text-error mt-2">{t(state.rateLimited ? 'bookLookup.rateLimited' : 'bookLookup.unavailable')}</p>
        )}
        {state.kind === 'results' && state.results.length === 0 && (
          <p className="text-sm text-muted mt-2">{t('bookLookup.noResults')}</p>
        )}
      </div>

      {state.kind === 'results' && state.results.length > 0 && (
        <div className="mt-2 border border-line rounded-control overflow-hidden">
          <div className="flex items-center justify-between gap-2 bg-tint px-3 py-2">
            <p className="text-xs text-ink">{t('bookLookup.helper')}</p>
            <IconButton onClick={close} label={t('common.close')} className="-my-1 -mr-2">
              <X />
            </IconButton>
          </div>
          <ul className="divide-y divide-line">
            {state.results.map((result, i) => (
              <li key={`${result.sourceKey}-${i}`}>
                <button
                  type="button"
                  onClick={() => { onPick(result); close(); }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left cursor-pointer hover:bg-tint transition-colors -outline-offset-2"
                >
                  <span aria-hidden="true"><BookCover coverUrl={result.coverUrl} title="" size="sm" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-ink break-words">{result.title}</span>
                    <span className="block text-xs text-muted">{[result.author, result.year].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
