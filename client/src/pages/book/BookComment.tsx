import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookCommentResponse } from '@readingcircle/shared';
import { Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Avatar } from '@/components/Avatar';
import { Button, IconButton, Textarea, useConfirm } from '@/components/ui';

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
  const [ask, dialog] = useConfirm();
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

  const remove = () => ask({
    title: t('bookDetail.confirmDeleteComment'),
    body: <p>{t('common.noUndo')}</p>,
    confirmLabel: t('bookDetail.deleteComment'),
    keepLabel: t('bookDetail.keepComment'),
    danger: true,
    action: async () => {
      await api(url, { method: 'DELETE' });
      onChanged();
    },
  });

  return (
    <div className="border-b border-line pb-4 last:border-0">
      <div className="flex items-center gap-2 mb-1 min-h-control">
        <Avatar userId={comment.userId} username={comment.username} size="sm" />
        <span className="text-sm font-bold text-ink">{comment.username}</span>
        <span className="text-xs text-muted">
          {formatDate(comment.createdAt)}
          {comment.updatedAt && ` · ${t('bookDetail.commentEdited')}`}
        </span>
        {draft === null && (canEdit || canDelete) && (
          <span className="ml-auto flex items-center gap-1">
            {canEdit && (
              <IconButton label={t('bookDetail.editComment')} onClick={() => { setDraft(comment.content); setError(''); }} disabled={busy}>
                <Pencil />
              </IconButton>
            )}
            {canDelete && (
              <IconButton label={t('bookDetail.deleteComment')} tone="danger" onClick={remove} disabled={busy}>
                <Trash2 />
              </IconButton>
            )}
          </span>
        )}
      </div>

      {draft === null ? (
        <p className="text-sm text-ink whitespace-pre-wrap">{comment.content}</p>
      ) : (
        <form onSubmit={save} className="space-y-2">
          <Textarea value={draft} onChange={e => setDraft(e.target.value)} rows={3} maxLength={2000} autoFocus
            aria-label={t('bookDetail.editComment')} className="resize-y" />
          <div className="flex gap-2">
            <Button variant="primary" type="submit" busy={busy} disabled={!draft.trim()}>
              {t('common.save')}
            </Button>
            <Button variant="quiet" onClick={() => { setDraft(null); setError(''); }} disabled={busy}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
      {dialog}
      {error && <p role="alert" className="text-sm text-error mt-2">{error}</p>}
    </div>
  );
}
