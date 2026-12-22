import { memo, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle, CheckCircle, CircleDashed, Copy, HelpCircle, MinusCircle, Pencil, SearchX, XCircle,
  type LucideIcon,
} from 'lucide-react';
import { BOOK_TYPES } from '@readingcircle/shared';
import type { ImportJobRow, ImportRowStatus } from '@readingcircle/shared';
import { BookCover } from '@/components/BookCover';
import { errorMessage } from '@/lib/importJobs';
import { ErrorAlert } from './ErrorAlert';
import type { RowUpdate } from './types';

const statusStyles: Record<ImportRowStatus, { icon: LucideIcon; className: string }> = {
  pending: { icon: CircleDashed, className: 'bg-warm-gray text-brown' },
  matched: { icon: CheckCircle, className: 'bg-sage/20 text-sage-dark' },
  ambiguous: { icon: HelpCircle, className: 'bg-amber-100 text-amber-800' },
  not_found: { icon: SearchX, className: 'bg-red-50 text-red-700' },
  duplicate: { icon: Copy, className: 'bg-warm-gray-light text-brown' },
  skipped: { icon: MinusCircle, className: 'bg-warm-gray-light text-brown' },
  imported: { icon: CheckCircle, className: 'bg-sage/20 text-sage-dark' },
  error: { icon: XCircle, className: 'bg-red-50 text-red-700' },
};

const inputClass = 'w-full px-3 py-2 rounded-lg border border-warm-gray bg-cream/50 text-brown text-sm focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition';
const actionClass = 'inline-flex items-center gap-1.5 px-3 py-1.5 border border-warm-gray text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-xs font-medium disabled:opacity-50';

const textFields = [
  { key: 'title', label: 'books.titleLabel', maxLength: undefined },
  { key: 'author', label: 'books.authorLabel', maxLength: undefined },
  { key: 'year', label: 'books.yearLabel', maxLength: 30 },
  { key: 'country', label: 'books.countryLabel', maxLength: 50 },
  { key: 'originalLanguage', label: 'books.originalLanguageLabel', maxLength: 50 },
] as const;

interface RowProps {
  row: ImportJobRow;
  disabled: boolean;
  onUpdateRow: (rowId: string, update: RowUpdate) => Promise<void>;
}

function toDraft({ resolved }: ImportJobRow) {
  return {
    title: resolved.title,
    author: resolved.author,
    year: resolved.year ?? '',
    country: resolved.country ?? '',
    originalLanguage: resolved.originalLanguage ?? '',
    type: resolved.type ?? '',
    introduction: resolved.introduction ?? '',
  };
}

export const ImportReviewRow = memo(function ImportReviewRow({ row, disabled, onUpdateRow }: RowProps) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState<ReturnType<typeof toDraft> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { resolved, status } = row;
  const { icon: StatusIcon, className: statusClass } = statusStyles[status];
  const muted = status === 'duplicate' || status === 'skipped';
  const name = resolved.title || row.input.title;

  const save = async (update: RowUpdate) => {
    setSaving(true);
    setError('');
    try {
      await onUpdateRow(row.id, update);
      return true;
    } catch (err: unknown) {
      setError(errorMessage(err, t('importJob.networkError')));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    // Send only what changed
    const before = toDraft(row);
    const update: RowUpdate = {};
    if (draft.title !== before.title) update.title = draft.title.trim();
    if (draft.author !== before.author) update.author = draft.author.trim();
    for (const key of ['year', 'country', 'originalLanguage', 'type', 'introduction'] as const) {
      if (draft[key] !== before[key]) update[key] = draft[key].trim() || null;
    }
    if (Object.keys(update).length === 0 || await save(update)) setDraft(null);
  };

  // A title-only match may be another book with the same title
  const hasOtherMatches = status === 'matched' && !row.input.author?.trim() && row.candidates.length > 1;

  const candidateList = (
    <ul className="space-y-1.5">
      {row.candidates.map((candidate, index) => (
        <li key={`${candidate.sourceKey}-${index}`}>
          <button type="button" disabled={disabled || saving} onClick={() => save({ candidateIndex: index })}
            className="w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg border border-warm-gray bg-cream/50 hover:border-burgundy hover:bg-cream transition-colors text-sm text-brown disabled:opacity-50">
            <span aria-hidden="true"><BookCover coverUrl={candidate.coverUrl} title="" size="sm" /></span>
            <span className="min-w-0 break-words">
              {[candidate.title, candidate.author, candidate.year].filter(Boolean).join(' — ')}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const details = [resolved.year, resolved.country, resolved.originalLanguage, resolved.type].filter(Boolean).join(' · ');

  return (
    <li className={`p-3 sm:p-4 space-y-3 ${muted ? 'bg-warm-gray-light/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="w-7 pt-1 text-xs text-brown-light text-right flex-shrink-0">{row.position}</span>
        <div className={muted ? 'opacity-50' : ''}>
          <BookCover key={resolved.coverUrl} coverUrl={resolved.coverUrl} title={name} size="sm" />
        </div>
        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
          <div className="flex-1 min-w-0">
            <p className={`font-serif font-semibold break-words ${muted ? 'text-brown-light' : 'text-brown'}`}>{name}</p>
            <p className="text-sm text-brown-light">
              {resolved.author || <span className="italic">{t('importJob.noAuthor')}</span>}
            </p>
            {details && <p className="text-xs text-brown-light mt-0.5">{details}</p>}
            {name !== row.input.title && (
              <p className="text-xs text-brown-light mt-0.5 italic">{t('importJob.yourEntry', { title: row.input.title })}</p>
            )}
            {status === 'duplicate' && <p className="text-xs text-brown mt-1">{t('importJob.alreadyInList')}</p>}
            {status === 'not_found' && <p className="text-xs text-brown mt-1">{t('importJob.notFoundHint')}</p>}
            {row.message && <p className={`text-xs mt-1 ${status === 'error' ? 'text-red-700' : 'text-brown'}`}>{row.message}</p>}
          </div>
          <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-2 flex-shrink-0">
            <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full ${statusClass}`}>
              <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
              {t(`importJob.status.${status}`)}
            </span>
            {row.confidence && (
              <span className="text-xs text-brown-light">{t(`importJob.confidence.${row.confidence}`)}</span>
            )}
            <div className="flex gap-2">
              <button type="button" className={actionClass} disabled={disabled}
                aria-expanded={!!draft}
                aria-label={t('importJob.editRow', { title: name })}
                onClick={() => setDraft(draft ? null : toDraft(row))}>
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                {t('importJob.edit')}
              </button>
              {status !== 'duplicate' && (
                <button type="button" className={actionClass} disabled={disabled || saving}
                  aria-label={t(status === 'skipped' ? 'importJob.includeRow' : 'importJob.skipRow', { title: name })}
                  onClick={() => save({ skip: status !== 'skipped' })}>
                  {status === 'skipped' ? t('importJob.include') : t('importJob.skip')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && <ErrorAlert message={error} />}

      {status === 'ambiguous' && !draft && row.candidates.length > 0 && (
        <div className="sm:ml-10 space-y-1.5">
          <p className="text-xs font-medium text-brown flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            {t('importJob.chooseCandidate')}
          </p>
          {candidateList}
        </div>
      )}

      {hasOtherMatches && !draft && (
        <details className="sm:ml-10">
          <summary className="cursor-pointer text-xs text-brown-light hover:text-brown">{t('importJob.otherMatches')}</summary>
          <div className="mt-1.5">{candidateList}</div>
        </details>
      )}

      {draft && (
        <form onSubmit={submitEdit} className="sm:ml-10 bg-cream/50 rounded-lg border border-warm-gray p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {textFields.map(field => (
              <div key={field.key}>
                <label htmlFor={`${id}-${field.key}`} className="block text-xs font-medium text-brown mb-1">{t(field.label)}</label>
                <input
                  id={`${id}-${field.key}`}
                  type="text"
                  value={draft[field.key]}
                  onChange={e => setDraft({ ...draft, [field.key]: e.target.value })}
                  required={field.key === 'title'}
                  maxLength={field.maxLength}
                  className={inputClass}
                />
              </div>
            ))}
            <div>
              <label htmlFor={`${id}-type`} className="block text-xs font-medium text-brown mb-1">{t('books.typeLabel')}</label>
              <select id={`${id}-type`} value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value })} className={inputClass}>
                <option value="">--</option>
                {draft.type && !(BOOK_TYPES as readonly string[]).includes(draft.type) && <option value={draft.type}>{draft.type}</option>}
                {BOOK_TYPES.map(bt => <option key={bt} value={bt}>{bt}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor={`${id}-introduction`} className="block text-xs font-medium text-brown mb-1">{t('books.introductionLabel')}</label>
            <textarea
              id={`${id}-introduction`}
              value={draft.introduction}
              onChange={e => setDraft({ ...draft, introduction: e.target.value })}
              rows={2}
              className={`${inputClass} resize-none`}
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={disabled || saving}
              className="px-3 py-1.5 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium disabled:opacity-50">
              {saving ? t('bookDetail.saving') : t('common.save')}
            </button>
            <button type="button" onClick={() => setDraft(null)}
              className="px-3 py-1.5 text-brown hover:bg-warm-gray-light rounded-lg transition-colors text-sm">
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
    </li>
  );
});
