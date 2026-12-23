import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { BookOpen, ArrowLeft, MessageSquare, Calendar, Pencil, Trash2, X, CheckCircle } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import { BookLookupField } from '@/components/import/BookLookupField';
import { formatDate, meetLabel } from '@/lib/utils';
import { phaseDotColors, phaseTextColors } from '@/lib/phase-styles';
import type { BookDetailResponse } from '@readingcircle/shared';
import { BOOK_TYPES } from '@readingcircle/shared';
import type { MeetPhase } from '@readingcircle/shared';
import { Alert, Button, Card, EmptyState, IconButton, Input, Inset, Label, Loading, PageTitle, SectionTitle, Select, TextLink, Textarea } from '@/components/ui';

export function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [book, setBook] = useState<BookDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [readError, setReadError] = useState('');

  // Edit state
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: '', author: '', introduction: '', year: '', country: '', originalLanguage: '', type: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api<BookDetailResponse>(`/books/${id}`);
        if (!cancelled) setBook(data);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [id]);

  async function loadBook() {
    try {
      const data = await api<BookDetailResponse>(`/books/${id}`);
      setBook(data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  const canEditOrDelete = book && user && (book.addedBy === user.id || user.isAdmin);
  const canDelete = canEditOrDelete && book.selectedInMeets.length === 0 && book.candidateInMeets.length === 0;

  const startEditing = () => {
    if (!book) return;
    setEditForm({ title: book.title, author: book.author, introduction: book.introduction || '', year: book.year || '', country: book.country || '', originalLanguage: book.originalLanguage || '', type: book.type || '' });
    setEditError('');
    setEditing(true);
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.title.trim() || !editForm.author.trim()) return;
    setEditSaving(true);
    setEditError('');
    try {
      await api(`/books/${id}`, {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });
      setEditing(false);
      loadBook();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Failed to update book');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/books/${id}`, { method: 'DELETE' });
      navigate('/books');
    } catch (err: unknown) {
      // Shown inside the confirmation box, so that stays open
      setDeleteError(err instanceof ApiError ? err.message : 'Failed to delete book');
    } finally {
      setDeleting(false);
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmitting(true);
    setCommentError('');
    try {
      await api(`/books/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: comment }),
      });
      setComment('');
      loadBook();
    } catch (err: unknown) {
      setCommentError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleRead = async () => {
    if (!book) return;
    setReadError('');
    try {
      if (book.userHasRead) {
        await api(`/users/me/books/${id}`, { method: 'DELETE' });
      } else {
        await api(`/users/me/books/${id}`, { method: 'POST' });
      }
      loadBook();
    } catch (err: unknown) {
      setReadError(err instanceof Error ? err.message : t('common.actionFailed'));
    }
  };

  if (loading) {
    return <Loading>{t('common.loading')}</Loading>;
  }
  if (loadError) {
    return <Alert>{t('common.loadError')}</Alert>;
  }

  if (!book) {
    return (
      <EmptyState icon={BookOpen} bare>{t('bookDetail.bookNotFound')}</EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <TextLink to="/books" className="inline-flex items-center gap-1 text-sm">
        <ArrowLeft /> {t('bookDetail.backToReadingList')}
      </TextLink>

      {/* Book info */}
      <Card className={book.isRead ? 'sm:p-6 border-l-4 border-l-accent' : 'sm:p-6'}>
        {editing ? (
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="flex items-center justify-between">
              <SectionTitle>{t('bookDetail.editBook')}</SectionTitle>
              <IconButton onClick={() => setEditing(false)} label={t('common.close')}>
                <X />
              </IconButton>
            </div>
            {editError && (
              <Alert>{editError}</Alert>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <BookLookupField
                id="edit-book-title"
                title={editForm.title}
                author={editForm.author}
                onTitleChange={title => setEditForm({ ...editForm, title })}
                onPick={result => setEditForm(form => ({
                  ...form,
                  title: result.title,
                  author: form.author || result.author,
                  year: form.year || result.year || '',
                  originalLanguage: form.originalLanguage || result.originalLanguage || '',
                }))}
              />
              <div>
                <Label htmlFor="edit-book-author">{t('books.authorLabel')} *</Label>
                <Input
                  id="edit-book-author"
                  type="text"
                  value={editForm.author}
                  onChange={e => setEditForm({ ...editForm, author: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="edit-book-year">{t('books.yearLabel')}</Label>
                <Input
                  id="edit-book-year"
                  type="text"
                  value={editForm.year}
                  onChange={e => setEditForm({ ...editForm, year: e.target.value })}
                  maxLength={30}
                  placeholder="e.g. 1984"
                />
              </div>
              <div>
                <Label htmlFor="edit-book-country">{t('books.countryLabel')}</Label>
                <Input
                  id="edit-book-country"
                  type="text"
                  value={editForm.country}
                  onChange={e => setEditForm({ ...editForm, country: e.target.value })}
                  maxLength={50}
                />
              </div>
              <div>
                <Label htmlFor="edit-book-language">{t('books.originalLanguageLabel')}</Label>
                <Input
                  id="edit-book-language"
                  type="text"
                  value={editForm.originalLanguage}
                  onChange={e => setEditForm({ ...editForm, originalLanguage: e.target.value })}
                  maxLength={50}
                />
              </div>
              <div>
                <Label htmlFor="edit-book-type">{t('books.typeLabel')}</Label>
                <Select
                  id="edit-book-type"
                  value={editForm.type}
                  onChange={e => setEditForm({ ...editForm, type: e.target.value })}
                >
                  <option value="">--</option>
                  {BOOK_TYPES.map(bt => <option key={bt} value={bt}>{bt}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="edit-book-introduction">{t('books.introductionLabel')}</Label>
              <Textarea
                id="edit-book-introduction"
                value={editForm.introduction}
                onChange={e => setEditForm({ ...editForm, introduction: e.target.value })}
                rows={4}
              />
            </div>
            <div className="flex gap-3">
              <Button variant="primary"
                type="submit"
                disabled={editSaving}
              >
                {editSaving ? t('bookDetail.saving') : t('bookDetail.saveChanges')}
              </Button>
              <Button variant="quiet"
                onClick={() => setEditing(false)}
              >
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex items-start gap-4">
              <BookCover coverUrl={book.coverUrl} title={book.title} size="lg" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <PageTitle>{book.title}</PageTitle>
                  {book.isRead && (
                    <CheckCircle className="text-primary" />
                  )}
                </div>
                <p className="text-lg text-muted mt-1">{t('common.by')} {book.author}</p>
                {(book.year || book.country || book.originalLanguage || book.type) && (
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-2 text-xs text-muted">
                    {[book.year, book.country, book.originalLanguage].filter(Boolean).map((val, i, arr) => (
                      <span key={i}>
                        {val}{i < arr.length - 1 && <span className="ml-1.5">·</span>}
                      </span>
                    ))}
                    {[book.year, book.country, book.originalLanguage].some(Boolean) && book.type && <span>·</span>}
                    {book.type && (
                      <span className="inline-flex items-center gap-1 text-primary font-bold">
                        <span className="size-1.5 rounded-full bg-primary inline-block" />
                        {book.type}
                      </span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 mt-3">
                  <Button
                    onClick={toggleRead}
                    aria-pressed={book.userHasRead}
                    className={book.userHasRead ? 'border-primary bg-tint text-primary' : ''}
                  >
                    <CheckCircle />
                    {book.userHasRead ? t('bookDetail.read') : t('bookDetail.markAsRead')}
                  </Button>
                  <span className="text-sm text-muted">{t('bookDetail.addedByOn', { name: book.addedByUsername, date: formatDate(book.createdAt) })}</span>
                </div>
                {readError && <Alert className="mt-3">{readError}</Alert>}
              </div>
              {canEditOrDelete && (
                <div className="flex items-center gap-2 shrink-0">
                  <IconButton
                    onClick={startEditing}
                    label={t('bookDetail.editBook')}
                  >
                    <Pencil />
                  </IconButton>
                  {canDelete ? (
                    <IconButton tone="danger"
                      onClick={() => setShowDeleteConfirm(true)}
                      label={t('common.delete')}
                    >
                      <Trash2 />
                    </IconButton>
                  ) : (
                    <IconButton
                      disabled
                      label={t('bookDetail.cannotDelete')}
                    >
                      <Trash2 />
                    </IconButton>
                  )}
                </div>
              )}
            </div>
            {book.introduction && (
              <Inset className="mt-6">
                <p className="text-ink whitespace-pre-wrap">{book.introduction}</p>
              </Inset>
            )}
          </>
        )}

        {/* Delete confirmation */}
        {showDeleteConfirm && (
          <Alert icon={false} className="mt-4 p-4">
            <p className="mb-3">{t('bookDetail.deleteConfirm', { title: book.title })}</p>
            {deleteError && (
              <p className="mb-3 font-bold">{deleteError}</p>
            )}
            <div className="flex gap-3">
              <Button variant="danger"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? t('bookDetail.deleting') : t('bookDetail.yesDelete')}
              </Button>
              <Button variant="quiet"
                onClick={() => { setShowDeleteConfirm(false); setDeleteError(''); }}
              >
                {t('common.cancel')}
              </Button>
            </div>
          </Alert>
        )}
      </Card>

      {/* Meet history */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <SectionTitle className="mb-3 flex items-center gap-2">
            <Calendar className="text-primary" />
            {t('bookDetail.selectedInMeets')}
          </SectionTitle>
          {book.selectedInMeets.length === 0 ? (
            <p className="text-sm text-muted">{t('bookDetail.notSelectedYet')}</p>
          ) : (
            <ul className="space-y-2">
              {book.selectedInMeets.map(m => (
                <li key={m.id}>
                  <TextLink to={`/meets/${m.id}`} className="text-sm flex items-center justify-between gap-3">
                    <span>{meetLabel(m)}</span>
                    <span className="flex items-center gap-1.5 text-xs font-normal whitespace-nowrap">
                      <span className={`size-2 rounded-full ${phaseDotColors[m.phase as MeetPhase]}`} />
                      <span className={phaseTextColors[m.phase as MeetPhase]}>{t('meets.phases.' + m.phase)}</span>
                    </span>
                  </TextLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionTitle className="mb-3 flex items-center gap-2">
            <BookOpen className="text-primary" />
            {t('bookDetail.candidateInMeets')}
          </SectionTitle>
          {book.candidateInMeets.length === 0 ? (
            <p className="text-sm text-muted">{t('bookDetail.notCandidateYet')}</p>
          ) : (
            <ul className="space-y-2">
              {book.candidateInMeets.map(m => (
                <li key={m.id}>
                  <TextLink to={`/meets/${m.id}`} className="text-sm flex items-center justify-between gap-3">
                    <span>{meetLabel(m)}</span>
                    <span className="flex items-center gap-1.5 text-xs font-normal whitespace-nowrap">
                      <span className={`size-2 rounded-full ${phaseDotColors[m.phase as MeetPhase]}`} />
                      <span className={phaseTextColors[m.phase as MeetPhase]}>{t('meets.phases.' + m.phase)}</span>
                    </span>
                  </TextLink>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Comments */}
      <Card>
        <SectionTitle className="mb-4 flex items-center gap-2">
          <MessageSquare className="text-muted" />
          {t('bookDetail.comments', { count: book.comments.length })}
        </SectionTitle>

        {book.comments.length > 0 && (
          <div className="space-y-4 mb-6">
            {book.comments.map(c => (
              <div key={c.id} className="border-b border-line pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-bold text-ink">{c.username}</span>
                  <span className="text-xs text-muted">{formatDate(c.createdAt)}</span>
                </div>
                <p className="text-sm text-ink whitespace-pre-wrap">{c.content}</p>
              </div>
            ))}
          </div>
        )}

        {commentError && <Alert className="mb-3">{commentError}</Alert>}

        <form onSubmit={handleComment} className="flex gap-2">
          <label htmlFor="book-comment" className="sr-only">{t('bookDetail.addComment')}</label>
          <Input
            id="book-comment"
            type="text"
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder={t('bookDetail.addComment')}
            className="flex-1"
          />
          <Button variant="primary"
            type="submit"
            disabled={submitting || !comment.trim()}
          >
            {t('common.post')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
