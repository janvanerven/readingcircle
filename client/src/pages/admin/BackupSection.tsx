import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Download } from 'lucide-react';
import { api, apiBlob } from '@/lib/api';
import { downloadBlob, todayStamp } from '@/lib/utils';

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
    <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
      <h2 className="font-serif font-semibold text-brown text-lg">{t('admin.backup')}</h2>
      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{error}</div>}

      <div className="space-y-2">
        <p className="text-sm text-brown-light">{t('admin.databaseBackupDesc')}</p>
        <button
          onClick={downloadDatabase}
          disabled={busy !== null}
          className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
        >
          <Database className="w-4 h-4" />
          {busy === 'database' ? t('admin.exporting') : t('admin.databaseBackupButton')}
        </button>
      </div>

      <div className="space-y-2 pt-4 border-t border-warm-gray-light">
        <p className="text-sm text-brown-light">{t('admin.exportBackupDesc')}</p>
        <button
          onClick={downloadJson}
          disabled={busy !== null}
          className="inline-flex items-center gap-2 px-4 py-2 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          {busy === 'json' ? t('admin.exporting') : t('admin.exportButton')}
        </button>
      </div>
    </div>
  );
}
