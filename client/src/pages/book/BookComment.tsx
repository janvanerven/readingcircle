import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookCommentResponse } from '@readingcircle/shared';
import { Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface Props {
  comment: BookCommentResponse;
  /** The author may change the text. */
  canEdit: boolean;
  /** The author and admins may delete it. */
  canDelete: boolean;
  onChanged: () => void;
}

/** One comment on a book, which its author can change and its author or an admin can delete. */
export function BookComment({ comment, canEdit, canDelete, onChanged }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/books/${comment.bookId}/comments/${comment.id}`;

  const run = async (request: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await request();
      setDraft(null);
      onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft === null || !draft.trim()) return;
    run(() => api(url, { method: 'PUT', body: JSON.stringify({ content: draft }) }));
  };

  const remove = () => {
    if (!confirm(t('bookDetail.confirmDeleteComment'))) return;
    run(() => api(url, { method: 'DELETE' }));
  };

  return (
    <div className="border-b border-warm-gray-light pb-4 last:border-0">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm font-medium text-brown">{comment.username}</span>
        <span className="text-xs text-brown-lighter">
          {formatDate(comment.createdAt)}
          {comment.updatedAt && ` · ${t('bookDetail.commentEdited')}`}
        </span>
        {draft === null && (canEdit || canDelete) && (
          <span className="ml-auto flex items-center gap-1">
            {canEdit && (
              <button type="button" onClick={() => { setDraft(comment.content); setError(''); }} disabled={busy}
                title={t('bookDetail.editComment')} aria-label={t('bookDetail.editComment')}
                className="p-1.5 text-brown-lighter hover:text-burgundy hover:bg-burgundy/5 rounded-lg transition-colors">
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={remove} disabled={busy}
                title={t('bookDetail.deleteComment')} aria-label={t('bookDetail.deleteComment')}
                className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </span>
        )}
      </div>

      {draft === null ? (
        <p className="text-sm text-brown whitespace-pre-wrap">{comment.content}</p>
      ) : (
        <form onSubmit={save} className="space-y-2">
          <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={3} maxLength={2000} autoFocus
            aria-label={t('bookDetail.editComment')}
            className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 text-sm" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !draft.trim()}
              className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium disabled:opacity-50">
              {t('common.save')}
            </button>
            <button type="button" onClick={() => { setDraft(null); setError(''); }} disabled={busy}
              className="px-4 py-2 text-brown-light hover:bg-warm-gray-light rounded-lg text-sm">
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
    </div>
  );
}
