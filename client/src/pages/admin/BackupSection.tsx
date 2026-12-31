import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Download } from 'lucide-react';
import { api, apiBlob } from '@/lib/api';
import { downloadBlob, todayStamp } from '@/lib/utils';
import { Alert, Button, Card, SectionTitle } from '@/components/ui';

/** Two downloads: the whole database to restore from, and a readable JSON of the club's history. */
export function BackupSection() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'database' | 'json' | null>(null);
  const [error, setError] = useState('');

  const run = async (kind: 'database' | 'json', download: () => Promise<void>) => {
    setBusy(kind);
    setError('');
    try {
      await download();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusy(null);
    }
  };

  const downloadDatabase = () => run('database', async () => {
    downloadBlob(await apiBlob('/export/backup'), `readingcircle-${todayStamp()}.db`);
  });

  const downloadJson = () => run('json', async () => {
    const data = await api('/export');
    downloadBlob(JSON.stringify(data, null, 2), `readingcircle-export-${todayStamp()}.json`, 'application/json');
  });

  return (
    <Card className="space-y-4">
      <SectionTitle>{t('admin.backup')}</SectionTitle>
      {error && <Alert>{error}</Alert>}

      <div className="space-y-2">
        <p className="text-sm text-muted">{t('admin.databaseBackupDesc')}</p>
        <Button variant="primary"
          onClick={downloadDatabase}
          busy={busy === 'database'}
          disabled={busy === 'json'}
        >
          <Database />
          {busy === 'database' ? t('admin.exporting') : t('admin.databaseBackupButton')}
        </Button>
      </div>

      <div className="space-y-2 pt-4 border-t border-line">
        <p className="text-sm text-muted">{t('admin.exportBackupDesc')}</p>
        <Button
          onClick={downloadJson}
          busy={busy === 'json'}
          disabled={busy === 'database'}
        >
          <Download />
          {busy === 'json' ? t('admin.exporting') : t('admin.exportButton')}
        </Button>
      </div>
    </Card>
  );
}
