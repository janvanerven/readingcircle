import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X, FileText, Search } from 'lucide-react';
import { parseCsv } from '@readingcircle/shared';
import { MAX_IMPORT_ROWS, rowsFromLines, rowsFromRecords, type ImportInputRow } from '@/lib/importJobs';
import { ErrorAlert } from './ErrorAlert';

interface ImportStartFormProps {
  starting: boolean;
  onStart: (rows: ImportInputRow[]) => void;
}

export function ImportStartForm({ starting, onStart }: ImportStartFormProps) {
  const { t } = useTranslation();
  const textId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; rows: ImportInputRow[] } | null>(null);
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState('');

  const rows = file ? file.rows : rowsFromLines(text);
  const tooMany = rows.length > MAX_IMPORT_ROWS;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFileError('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = rowsFromRecords(parseCsv(ev.target?.result as string));
      if (parsed.length === 0) {
        setFileError(t('importJob.noTitles'));
        setFile(null);
        return;
      }
      setFile({ name: selected.name, rows: parsed });
    };
    reader.readAsText(selected);
    // Allow picking the same file again after removing it
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 px-4 py-2 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm font-medium cursor-pointer focus-within:ring-2 focus-within:ring-burgundy focus-within:ring-offset-2">
          <Upload className="w-4 h-4" />
          {t('importJob.chooseCsv')}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileSelect}
            className="sr-only"
          />
        </label>
        {file && (
          <span className="inline-flex items-center gap-2 text-sm text-brown">
            <FileText className="w-4 h-4 text-brown-light" />
            {file.name}
            <button type="button" onClick={() => setFile(null)} aria-label={t('importJob.removeFile')}
              className="text-brown-lighter hover:text-brown p-1">
              <X className="w-4 h-4" />
            </button>
          </span>
        )}
      </div>

      {fileError && <ErrorAlert message={fileError} />}

      {!file && (
        <div>
          <label htmlFor={textId} className="block text-sm font-medium text-brown mb-1">{t('importJob.pasteLabel')}</label>
          <textarea
            id={textId}
            value={text}
            onChange={e => setText(e.target.value)}
            rows={5}
            placeholder={t('importJob.pastePlaceholder')}
            className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-cream/50 text-brown text-sm placeholder:text-brown-lighter focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition"
          />
        </div>
      )}

      {tooMany && <ErrorAlert message={t('importJob.tooMany', { max: MAX_IMPORT_ROWS, count: rows.length })} />}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onStart(rows)}
          disabled={starting || rows.length === 0 || tooMany}
          className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          {starting ? t('importJob.starting') : t('importJob.startLookup')}
        </button>
        <span className="text-sm text-brown-light" aria-live="polite">
          {t('importJob.rowCount', { count: rows.length })}
        </span>
      </div>
    </div>
  );
}
