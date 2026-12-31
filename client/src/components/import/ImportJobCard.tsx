import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '@/lib/api';
import { errorMessage, findActiveJob, isProcessing, type ImportInputRow } from '@/lib/importJobs';
import type { ImportJob, ImportJobCommitResult, ImportJobRow } from '@readingcircle/shared';
import { ErrorAlert } from './ErrorAlert';
import { ImportStartForm } from './ImportStartForm';
import { ImportReviewTable, type RowUpdate } from './ImportReviewTable';
import { Alert, Button, Card, Loading, SectionTitle, Spinner, useConfirm } from '@/components/ui';

const POLL_MS = 2000;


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
  const [ask, dialog] = useConfirm();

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
  const remove = (kind: 'cancel' | 'discard') => {
    if (!job) return;
    const cancelling = kind === 'cancel';
    ask({
      title: t(cancelling ? 'importJob.cancelTitle' : 'importJob.discardTitle'),
      body: <p>{t(cancelling ? 'importJob.confirmCancel' : 'importJob.confirmDiscard')}</p>,
      confirmLabel: t(cancelling ? 'importJob.cancelLookup' : 'importJob.discard'),
      keepLabel: t(cancelling ? 'importJob.keepLooking' : 'importJob.keepReviewing'),
      danger: true,
      action: async () => {
        try {
          await api(`/import-jobs/${job.id}`, { method: 'DELETE' });
        } catch (err: unknown) {
          // Already gone is what was asked for
          if (!(err instanceof ApiError && err.status === 404)) throw new Error(errorMessage(err, t('importJob.networkError')), { cause: err });
        }
        reset();
        if (cancelling) setNotice(t('importJob.cancelled'));
      },
    });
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
    <Card className="space-y-4">
      <SectionTitle>{t('importJob.title')}</SectionTitle>
      <p className="text-sm text-muted">{t('importJob.description')}</p>

      {notice && <Alert tone="info" role="status">{notice}</Alert>}
      {error && <ErrorAlert message={error} />}
      {pollError && <ErrorAlert message={pollError} />}

      {loading ? (
        <Loading inline>{t('common.loading')}</Loading>
      ) : result ? (
        <div className="space-y-3">
          <Alert tone="success">
            <p className="font-bold">{t('importJob.imported', { count: result.imported })}</p>
            {result.skipped > 0 && <p className="text-muted mt-1">{t('importJob.leftOut', { count: result.skipped })}</p>}
            {result.errors.length > 0 && (
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-muted">
                {result.errors.map((err, i) => (
                  <li key={i}>{t('admin.rowError', { row: err.row, error: err.error })}</li>
                ))}
              </ul>
            )}
          </Alert>
          <Button onClick={reset}>{t('importJob.startAnother')}</Button>
        </div>
      ) : !job ? (
        <ImportStartForm starting={busy} onStart={start} />
      ) : processing ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-ink font-bold"><Spinner className="text-primary" /> {t('importJob.lookingUp')}</span>
            <span className="text-muted">{t('importJob.progress', { processed: job.processed, total: job.total })}</span>
          </div>
          <div
            role="progressbar"
            aria-label={t('importJob.lookingUp')}
            aria-valuemin={0}
            aria-valuenow={job.processed}
            aria-valuemax={job.total}
            className="h-2 bg-line rounded-full overflow-hidden"
          >
            <div className="h-full bg-primary rounded-full transition-[width] duration-500" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-xs text-muted">{t('importJob.canLeave')}</p>
          <Button disabled={busy}
            onClick={() => remove('cancel')}>
            {t('importJob.cancelLookup')}
          </Button>
        </div>
      ) : job.status === 'review' ? (
        <ImportReviewTable
          key={job.id}
          rows={job.rows}
          committing={busy}
          saving={savingRows > 0}
          onUpdateRow={updateRow}
          onCommit={commit}
          onDiscard={() => remove('discard')}
        />
      ) : (
        <div className="space-y-3">
          {job.status === 'failed'
            ? <ErrorAlert message={t('importJob.failed')} />
            : <p role="status" className="text-sm text-ink">{job.status === 'committed' ? t('importJob.alreadyCommitted') : t('importJob.cancelled')}</p>}
          <Button onClick={reset}>{t('importJob.startAnother')}</Button>
        </div>
      )}
      {dialog}
    </Card>
  );
}
