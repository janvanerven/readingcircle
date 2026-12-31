import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Upload, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, downloadBlob } from '@/lib/utils';
import { Alert, Button, Card, IconButton, MailNote, SectionTitle, buttonVariants, focusWithinRing, tableClass, useConfirm } from '@/components/ui';

interface ImportResult {
  imported: number;
  skipped?: number;
  errors: { row: number; error: string }[];
}

export interface CsvColumn<Row> {
  key: keyof Row & string;
  header: string;
  /** An empty cell makes the row unusable. */
  required?: boolean;
  /** A filled cell the server would refuse. */
  isInvalid?: (row: Row) => boolean;
  tone?: 'strong' | 'light' | 'lighter';
}

interface Props<Row extends Record<string, string>> {
  title: string;
  description: string;
  /** Column names of the empty template, in order. */
  templateHeaders: readonly string[];
  templateName: string;
  parse: (text: string) => Row[];
  columns: CsvColumn<Row>[];
  showRowNumbers?: boolean;
  /** Shown when no row has all required cells. */
  noValidRowsMessage: string;
  /** Where the rows go, and under which name in the request. */
  endpoint: string;
  bodyKey: string;
  importLabel: (count: number) => string;
  importedLabel: (count: number) => string;
}

const TONES = { strong: 'text-ink', light: 'text-muted', lighter: 'text-muted' };

/** Pick a CSV file, look the rows over, then send them to the server. */
export function CsvImportSection<Row extends Record<string, string>>(props: Props<Row>) {
  const { t } = useTranslation();
  const { columns } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Row[]>([]);
  const [ask, dialog] = useConfirm();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [fileError, setFileError] = useState('');

  const required = columns.filter(c => c.required);
  const isComplete = (row: Row) => required.every(c => row[c.key]);

  const resetFile = () => {
    setPreview([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError('');
    setResult(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = props.parse(ev.target?.result as string);
      if (rows.length === 0) {
        setFileError(t('admin.noDataRows'));
        setPreview([]);
      } else if (!rows.some(isComplete)) {
        setFileError(props.noValidRowsMessage);
        setPreview([]);
      } else {
        setPreview(rows);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = () => {
    if (preview.length === 0) return;
    ask({
      title: t('admin.importConfirmTitle', { count: preview.length }),
      body: <><p>{t('admin.importConfirmMeans')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
      confirmLabel: props.importLabel(preview.length),
      keepLabel: t('progress.notYet'),
      action: runImport,
    });
  };

  const runImport = async () => {
    setResult(null);
    const data = await api<ImportResult>(props.endpoint, {
      method: 'POST',
      body: JSON.stringify({ [props.bodyKey]: preview }),
    });
    setResult(data);
    resetFile();
  };

  const clearPreview = () => {
    resetFile();
    setFileError('');
    setResult(null);
  };

  return (
    <Card className="space-y-4">
      <SectionTitle>{props.title}</SectionTitle>
      <p className="text-sm text-muted">{props.description}</p>

      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => downloadBlob(props.templateHeaders.join(',') + '\n', props.templateName, 'text/csv')}
        >
          <Download />
          {t('admin.downloadTemplate')}
        </Button>

        <label className={cn(buttonVariants({ variant: 'primary' }), focusWithinRing)}>
          <Upload />
          {t('admin.selectCsvFile')}
          <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileSelect} className="sr-only" />
        </label>
      </div>

      {fileError && (
        <Alert>{fileError}</Alert>
      )}

      {result && (
        <Alert tone="success">
          <p className="font-bold">{props.importedLabel(result.imported)}</p>
          {!!result.skipped && (
            <p className="text-muted mt-1">{t('admin.duplicatesSkipped', { count: result.skipped })}</p>
          )}
          {result.errors.length > 0 && (
            <div className="text-muted mt-2">
              <p className="font-bold text-ink">{t('admin.skipped', { count: result.errors.length })}</p>
              <ul className="list-disc list-inside mt-1 space-y-0.5">
                {result.errors.map((err, i) => (
                  <li key={i}>{t('admin.rowError', { row: err.row, error: err.error })}</li>
                ))}
              </ul>
            </div>
          )}
        </Alert>
      )}

      {preview.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionTitle as="h3">{t('admin.preview', { count: preview.length })}</SectionTitle>
            <IconButton onClick={clearPreview} label={t('common.close')}>
              <X />
            </IconButton>
          </div>
          <div className="overflow-x-auto border border-line rounded-control">
            <table className={tableClass.table}>
              <thead>
                <tr>
                  {props.showRowNumbers && <th className={cn(tableClass.th, 'px-3')}>#</th>}
                  {columns.map(c => <th key={c.key} className={cn(tableClass.th, 'px-3')}>{c.header}</th>)}
                </tr>
              </thead>
              <tbody>
                {preview.map((row, i) => {
                  const unusable = !isComplete(row) || columns.some(c => c.isInvalid?.(row));
                  return (
                    <tr key={i} className={cn('last:*:border-b-0', unusable && 'bg-error-tint')}>
                      {props.showRowNumbers && <td className={cn(tableClass.td, 'px-3 text-muted')}>{i + 1}</td>}
                      {columns.map(c => {
                        const missing = c.required && !row[c.key];
                        return (
                          <td key={c.key} className={cn(tableClass.td, 'px-3',
                            missing ? 'text-error italic' : c.isInvalid?.(row) ? 'text-error' : TONES[c.tone ?? 'light'])}>
                            {missing ? t('admin.missing') : row[c.key]}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Button variant="primary"
            onClick={handleImport}
          >
            {props.importLabel(preview.length)}
          </Button>
        </div>
      )}
      {dialog}
    </Card>
  );
}
