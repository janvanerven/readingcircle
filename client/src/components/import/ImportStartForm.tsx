import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X, FileText, Search } from 'lucide-react';
import { parseCsv } from '@readingcircle/shared';
import { MAX_IMPORT_ROWS, rowsFromLines, rowsFromRecords, type ImportInputRow } from '@/lib/importJobs';
import { ErrorAlert } from './ErrorAlert';
import { Button, IconButton, Label, Textarea, buttonVariants, focusWithinRing } from '@/components/ui';
import { cn } from '@/lib/utils';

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
        <label className={cn(buttonVariants(), focusWithinRing)}>
          <Upload />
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
          <span className="inline-flex items-center gap-2 text-sm text-ink">
            <FileText className="text-muted" />
            {file.name}
            <IconButton onClick={() => setFile(null)} label={t('importJob.removeFile')}>
              <X />
            </IconButton>
          </span>
        )}
      </div>

      {fileError && <ErrorAlert message={fileError} />}

      {!file && (
        <div>
          <Label htmlFor={textId}>{t('importJob.pasteLabel')}</Label>
          <Textarea
            id={textId}
            value={text}
            onChange={e => setText(e.target.value)}
            rows={5}
            placeholder={t('importJob.pastePlaceholder')}
          />
        </div>
      )}

      {tooMany && <ErrorAlert message={t('importJob.tooMany', { max: MAX_IMPORT_ROWS, count: rows.length })} />}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary"
          onClick={() => onStart(rows)}
          busy={starting}
          disabled={rows.length === 0 || tooMany}
        >
          <Search />
          {starting ? t('importJob.starting') : t('importJob.startLookup')}
        </Button>
        <span className="text-sm text-muted" aria-live="polite">
          {t('importJob.rowCount', { count: rows.length })}
        </span>
      </div>
    </div>
  );
}
