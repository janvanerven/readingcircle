import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { BookLookupResult } from '@readingcircle/shared';
import { BookCover } from '@/components/BookCover';

const MAX_RESULTS = 5;

interface BookLookupFieldProps {
  id: string;
  title: string;
  author: string;
  onTitleChange: (title: string) => void;
  onPick: (result: BookLookupResult) => void;
  inputClass: string;
}

type State =
  | { kind: 'idle' | 'loading' }
  | { kind: 'results'; results: BookLookupResult[] }
  | { kind: 'error'; rateLimited: boolean };

/** Title input with an explicit "Look up" button; no lookups happen while typing. */
export function BookLookupField({ id, title, author, onTitleChange, onPick, inputClass }: BookLookupFieldProps) {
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
      <label htmlFor={id} className="block text-sm font-medium text-brown mb-1">{t('books.titleLabel')} *</label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={title}
          onChange={e => onTitleChange(e.target.value)}
          required
          className={`${inputClass} min-w-0`}
        />
        <button
          type="button"
          onClick={lookup}
          disabled={title.trim().length < 2 || state.kind === 'loading'}
          className="inline-flex items-center gap-2 px-3 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm font-medium whitespace-nowrap disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          {t('bookLookup.button')}
        </button>
      </div>

      <div aria-live="polite">
        {state.kind === 'loading' && <p className="text-sm text-brown-light animate-pulse mt-2">{t('bookLookup.searching')}</p>}
        {state.kind === 'error' && (
          <p className="text-sm text-red-700 mt-2">{t(state.rateLimited ? 'bookLookup.rateLimited' : 'bookLookup.unavailable')}</p>
        )}
        {state.kind === 'results' && state.results.length === 0 && (
          <p className="text-sm text-brown-light mt-2">{t('bookLookup.noResults')}</p>
        )}
      </div>

      {state.kind === 'results' && state.results.length > 0 && (
        <div className="mt-2 border border-warm-gray rounded-lg overflow-hidden">
          <div className="flex items-start justify-between gap-2 bg-warm-gray-light px-3 py-2">
            <p className="text-xs text-brown">{t('bookLookup.helper')}</p>
            <button type="button" onClick={close} aria-label={t('common.close')} className="text-brown-light hover:text-brown">
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="divide-y divide-warm-gray">
            {state.results.map((result, i) => (
              <li key={`${result.sourceKey}-${i}`}>
                <button
                  type="button"
                  onClick={() => { onPick(result); close(); }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-cream transition-colors"
                >
                  <span aria-hidden="true"><BookCover coverUrl={result.coverUrl} title="" size="sm" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-brown break-words">{result.title}</span>
                    <span className="block text-xs text-brown-light">{[result.author, result.year].filter(Boolean).join(' · ')}</span>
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
