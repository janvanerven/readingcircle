import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle, Download, Upload, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, downloadBlob } from '@/lib/utils';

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

const TONES = { strong: 'text-brown', light: 'text-brown-light', lighter: 'text-brown-lighter' };

/** Pick a CSV file, look the rows over, then send them to the server. */
export function CsvImportSection<Row extends Record<string, string>>(props: Props<Row>) {
  const { t } = useTranslation();
  const { columns } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Row[]>([]);
  const [importing, setImporting] = useState(false);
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

  const handleImport = async () => {
    if (preview.length === 0) return;
    setImporting(true);
    setResult(null);
    try {
      const data = await api<ImportResult>(props.endpoint, {
        method: 'POST',
        body: JSON.stringify({ [props.bodyKey]: preview }),
      });
      setResult(data);
      resetFile();
    } catch (err: unknown) {
      setFileError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const clearPreview = () => {
    resetFile();
    setFileError('');
    setResult(null);
  };

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
      <h2 className="font-serif font-semibold text-brown text-lg">{props.title}</h2>
      <p className="text-sm text-brown-light">{props.description}</p>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => downloadBlob(props.templateHeaders.join(',') + '\n', props.templateName, 'text/csv')}
          className="inline-flex items-center gap-2 px-4 py-2 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm font-medium"
        >
          <Download className="w-4 h-4" />
          {t('admin.downloadTemplate')}
        </button>

        <label className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium cursor-pointer focus-within:ring-2 focus-within:ring-burgundy focus-within:ring-offset-2">
          <Upload className="w-4 h-4" />
          {t('admin.selectCsvFile')}
          <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileSelect} className="sr-only" />
        </label>
      </div>

      {fileError && (
        <div className="flex items-center gap-2 bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {fileError}
        </div>
      )}

      {result && (
        <div className="bg-sage/10 border border-sage/30 px-4 py-3 rounded-lg text-sm space-y-1">
          <div className="flex items-center gap-2 text-sage-dark font-medium">
            <CheckCircle className="w-4 h-4" />
            {props.importedLabel(result.imported)}
          </div>
          {!!result.skipped && (
            <p className="text-brown-light">{t('admin.duplicatesSkipped', { count: result.skipped })}</p>
          )}
          {result.errors.length > 0 && (
            <div className="text-brown-light mt-2">
              <p className="font-medium text-brown">{t('admin.skipped', { count: result.errors.length })}</p>
              <ul className="list-disc list-inside mt-1 space-y-0.5">
                {result.errors.map((err, i) => (
                  <li key={i}>{t('admin.rowError', { row: err.row, error: err.error })}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {preview.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-brown">{t('admin.preview', { count: preview.length })}</h3>
            <button onClick={clearPreview} aria-label={t('common.close')} className="text-brown-lighter hover:text-brown p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto border border-warm-gray rounded-lg">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-warm-gray-light text-brown text-left">
                  {props.showRowNumbers && <th className="px-3 py-2 font-medium">#</th>}
                  {columns.map(c => <th key={c.key} className="px-3 py-2 font-medium">{c.header}</th>)}
                </tr>
              </thead>
              <tbody>
                {preview.map((row, i) => {
                  const unusable = !isComplete(row) || columns.some(c => c.isInvalid?.(row));
                  return (
                    <tr key={i} className={cn('border-t border-warm-gray', unusable && 'bg-red-50/50')}>
                      {props.showRowNumbers && <td className="px-3 py-2 text-brown-lighter">{i + 1}</td>}
                      {columns.map(c => {
                        const missing = c.required && !row[c.key];
                        return (
                          <td key={c.key} className={cn('px-3 py-2',
                            missing ? 'text-red-500 italic' : c.isInvalid?.(row) ? 'text-red-500' : TONES[c.tone ?? 'light'])}>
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
          <button
            onClick={handleImport}
            disabled={importing}
            className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
          >
            {importing ? t('admin.importing') : props.importLabel(preview.length)}
          </button>
        </div>
      )}
    </div>
  );
}
