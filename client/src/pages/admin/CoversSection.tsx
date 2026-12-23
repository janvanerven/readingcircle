import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from 'lucide-react';
import { api } from '@/lib/api';
import { Alert, Button, Card, SectionTitle } from '@/components/ui';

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
    <Card className="space-y-4">
      <SectionTitle>{t('admin.fetchCovers')}</SectionTitle>
      <p className="text-sm text-muted">{t('admin.fetchCoversDesc')}</p>
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary"
          onClick={fetchCovers}
          disabled={fetching}
        >
          <Image />
          {fetching ? t('admin.fetchingCovers') : t('admin.fetchCovers')}
        </Button>
        {result && (
          <span className="text-sm text-primary font-bold">
            {t('admin.coversResult', { updated: result.updated, total: result.total })}
          </span>
        )}
      </div>
    </Card>
  );
}
