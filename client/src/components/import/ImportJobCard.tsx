import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { errorMessage, findActiveJob, isProcessing, type ImportInputRow } from '@/lib/importJobs';
import type { ImportJob, ImportJobCommitResult, ImportJobRow } from '@readingcircle/shared';
import { ErrorAlert } from './ErrorAlert';
import { ImportStartForm } from './ImportStartForm';
import { ImportReviewTable, type RowUpdate } from './ImportReviewTable';

const POLL_MS = 2000;

const secondaryButton = 'px-4 py-2 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm font-medium disabled:opacity-50';

export function ImportJobCard() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [result, setResult] = useState<ImportJobCommitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingRows, setSavingRows] = useState(0);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [notice, setNotice] = useState('');

  // Resume an unfinished job after a reload
  useEffect(() => {
    const controller = new AbortController();
    findActiveJob(controller.signal)
      .then(active => {
        if (controller.signal.aborted) return;
        setJob(active);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorMessage(err, t('importJob.networkError')));
        setLoading(false);
      });
    return () => controller.abort();
  }, [t]);

  const rowSaves = useRef(0);
  const jobId = job?.id;
  const processing = !!job && isProcessing(job.status);

  useEffect(() => {
    if (!jobId || !processing) return;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      try {
        const next = await api<ImportJob>(`/import-jobs/${jobId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setPollError('');
        setJob(next);
        if (!isProcessing(next.status)) return;
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setJob(null);
          return;
        }
        setPollError(errorMessage(err, t('importJob.networkError')));
      }
      timer = window.setTimeout(poll, POLL_MS);
    };
    timer = window.setTimeout(poll, POLL_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      setPollError('');
    };
  }, [jobId, processing, t]);

  const reset = () => {
    setJob(null);
    setResult(null);
    setError('');
    setNotice('');
  };

  const start = async (rows: ImportInputRow[]) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setJob(await api<ImportJob>('/import-jobs', { method: 'POST', body: JSON.stringify({ rows }) }));
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        try {
          const active = await findActiveJob();
          setJob(active);
          if (active) setNotice(t('importJob.alreadyActive'));
          else setError(err.message);
        } catch (loadErr: unknown) {
          setError(errorMessage(loadErr, t('importJob.networkError')));
        }
      } else {
        setError(errorMessage(err, t('importJob.networkError')));
      }
    } finally {
      setBusy(false);
    }
  };

  /** Cancels a pending or running job, deletes a finished one. */
  const remove = async (confirmText: string, doneNotice = '') => {
    if (!job || !confirm(confirmText)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/import-jobs/${job.id}`, { method: 'DELETE' });
      reset();
      setNotice(doneNotice);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) reset();
      else setError(errorMessage(err, t('importJob.networkError')));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!job) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setResult(await api<ImportJobCommitResult>(`/import-jobs/${job.id}/commit`, { method: 'POST' }));
      setJob(null);
    } catch (err: unknown) {
      setError(errorMessage(err, t('importJob.networkError')));
      // The job may have changed elsewhere; show its current state
      api<ImportJob>(`/import-jobs/${job.id}`).then(setJob).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const updateRow = useCallback(async (rowId: string, update: RowUpdate) => {
    if (!jobId) return;
    setSavingRows(n => n + 1);
    rowSaves.current++;
    try {
      const row = await api<ImportJobRow>(`/import-jobs/${jobId}/rows/${rowId}`, {
        method: 'PUT',
        body: JSON.stringify(update),
      });
      setJob(current => current && { ...current, rows: current.rows.map(r => (r.id === row.id ? row : r)) });
      // One edit can affect other rows, so reload them all in the background
      const save = ++rowSaves.current;
      api<ImportJob>(`/import-jobs/${jobId}`)
        .then(next => {
          // A later save makes this answer stale
          if (save !== rowSaves.current) return;
          setJob(current => (current?.id === next.id ? { ...current, rows: next.rows } : current));
        })
        .catch(() => {});
    } finally {
      setSavingRows(n => n - 1);
    }
  }, [jobId]);

  const percent = job && job.total > 0 ? Math.round((job.processed / job.total) * 100) : 0;

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
      <h2 className="font-serif font-semibold text-brown text-lg">{t('importJob.title')}</h2>
      <p className="text-sm text-brown-light">{t('importJob.description')}</p>

      {notice && <div role="status" className="bg-cream rounded-lg border border-warm-gray px-4 py-3 text-sm text-brown">{notice}</div>}
      {error && <ErrorAlert message={error} />}
      {pollError && <ErrorAlert message={pollError} />}

      {loading ? (
        <div className="text-brown-light animate-pulse text-sm">{t('common.loading')}</div>
      ) : result ? (
        <div className="space-y-3">
          <div role="status" className="bg-sage/10 border border-sage/30 px-4 py-3 rounded-lg text-sm space-y-1">
            <div className="flex items-center gap-2 text-sage-dark font-medium">
              <CheckCircle className="w-4 h-4" />
              {t('importJob.imported', { count: result.imported })}
            </div>
            {result.skipped > 0 && <p className="text-brown-light">{t('importJob.leftOut', { count: result.skipped })}</p>}
            {result.errors.length > 0 && (
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-brown-light">
                {result.errors.map((err, i) => (
                  <li key={i}>{t('admin.rowError', { row: err.row, error: err.error })}</li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" onClick={reset} className={secondaryButton}>{t('importJob.startAnother')}</button>
        </div>
      ) : !job ? (
        <ImportStartForm starting={busy} onStart={start} />
      ) : processing ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-brown font-medium">{t('importJob.lookingUp')}</span>
            <span className="text-brown-light">{t('importJob.progress', { processed: job.processed, total: job.total })}</span>
          </div>
          <div
            role="progressbar"
            aria-label={t('importJob.lookingUp')}
            aria-valuemin={0}
            aria-valuenow={job.processed}
            aria-valuemax={job.total}
            className="h-2.5 bg-warm-gray-light rounded-full overflow-hidden"
          >
            <div className="h-full bg-burgundy rounded-full transition-all duration-500" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-xs text-brown-light">{t('importJob.canLeave')}</p>
          <button type="button" disabled={busy} className={secondaryButton}
            onClick={() => remove(t('importJob.confirmCancel'), t('importJob.cancelled'))}>
            {t('importJob.cancelLookup')}
          </button>
        </div>
      ) : job.status === 'review' ? (
        <ImportReviewTable
          key={job.id}
          rows={job.rows}
          committing={busy}
          saving={savingRows > 0}
          onUpdateRow={updateRow}
          onCommit={commit}
          onDiscard={() => remove(t('importJob.confirmDiscard'))}
        />
      ) : (
        <div className="space-y-3">
          {job.status === 'failed'
            ? <ErrorAlert message={t('importJob.failed')} />
            : <p role="status" className="text-sm text-brown">{job.status === 'committed' ? t('importJob.alreadyCommitted') : t('importJob.cancelled')}</p>}
          <button type="button" onClick={reset} className={secondaryButton}>{t('importJob.startAnother')}</button>
        </div>
      )}
    </div>
  );
}
