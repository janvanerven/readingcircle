import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from 'lucide-react';
import { api } from '@/lib/api';

/** Looks up a cover for every book that has none. */
export function CoversSection() {
  const { t } = useTranslation();
  const [fetching, setFetching] = useState(false);
  const [result, setResult] = useState<{ total: number; updated: number } | null>(null);
  const [error, setError] = useState('');

  const fetchCovers = async () => {
    setFetching(true);
    setResult(null);
    setError('');
    try {
      setResult(await api<{ total: number; updated: number }>('/books/backfill-covers', { method: 'POST' }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setFetching(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
      <h2 className="font-serif font-semibold text-brown text-lg">{t('admin.fetchCovers')}</h2>
      <p className="text-sm text-brown-light">{t('admin.fetchCoversDesc')}</p>
      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{error}</div>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={fetchCovers}
          disabled={fetching}
          className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
        >
          <Image className="w-4 h-4" />
          {fetching ? t('admin.fetchingCovers') : t('admin.fetchCovers')}
        </button>
        {result && (
          <span className="text-sm text-sage-dark font-medium">
            {t('admin.coversResult', { updated: result.updated, total: result.total })}
          </span>
        )}
      </div>
    </div>
  );
}
