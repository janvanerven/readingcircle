import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { BookOpen, AlertTriangle, Check, X } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import type { CandidateResponse, MeetDetailResponse, BookResponse } from '@readingcircle/shared';
import { Alert, Badge, Button, Card, IconButton, Input, Inset, MailNote, SectionTitle, Select, useConfirm } from '@/components/ui';

type BookFilterValue = 'unread' | 'read' | 'all';

export function CandidatesSection({ meet, books, isHostOrAdmin, onUpdate }: {
  meet: MeetDetailResponse; books: BookResponse[]; isHostOrAdmin: boolean; onUpdate: () => void;
}) {
  const { t } = useTranslation();
  const [showAddCandidate, setShowAddCandidate] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState('');
  const [motivation, setMotivation] = useState('');
  const [adding, setAdding] = useState(false);
  const [bookFilter, setBookFilter] = useState<BookFilterValue>('unread');
  const [error, setError] = useState('');
  const [ask, dialog] = useConfirm();

  const addCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookId) return;
    setError('');
    setAdding(true);
    try {
      await api(`/meets/${meet.id}/candidates`, {
        method: 'POST',
        body: JSON.stringify({ bookId: selectedBookId, motivation: motivation || undefined }),
      });
      setSelectedBookId('');
      setMotivation('');
      setShowAddCandidate(false);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setAdding(false);
    }
  };

  const selectBook = (candidate: CandidateResponse) => ask({
    title: t('meetDetail.chooseBookTitle', { title: candidate.bookTitle }),
    body: <>
      <p>{t(meet.phase === 'draft' ? 'meetDetail.chooseBookDraftMeans' : 'meetDetail.chooseBookMeans')}</p>
      <MailNote sends={false}>{t(meet.emailEnabled ? 'mail.laterReading' : 'mail.none')}</MailNote>
    </>,
    confirmLabel: t('meetDetail.selectThisBook'),
    keepLabel: t('progress.notYet'),
    action: async () => {
      await api(`/meets/${meet.id}/candidates/select`, {
        method: 'POST',
        body: JSON.stringify({ bookId: candidate.bookId }),
      });
      onUpdate();
    },
  });

  const removeCandidate = (candidate: CandidateResponse) => ask({
    title: t('meetDetail.removeCandidateTitle', { title: candidate.bookTitle }),
    body: <><p>{t('meetDetail.removeCandidateMeans')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
    confirmLabel: t('meetDetail.removeCandidate'),
    keepLabel: t('meetDetail.keepCandidate'),
    danger: true,
    action: async () => {
      await api(`/meets/${meet.id}/candidates/${candidate.id}`, { method: 'DELETE' });
      onUpdate();
    },
  });

  const candidateBookIds = new Set(meet.candidates.map(c => c.bookId));
  const availableBooks = books
    .filter(b => !candidateBookIds.has(b.id) && b.id !== meet.selectedBookId)
    .filter(b => bookFilter === 'all' ? true : bookFilter === 'read' ? b.isRead : !b.isRead)
    .sort((a, b) => a.title.localeCompare(b.title));

  // Determine if selection is allowed
  const canSelectInDraft = meet.phase === 'draft' && meet.candidates.length === 1;
  const isRevealed = meet.votingPointsRevealed;
  const maxPoints = isRevealed && meet.candidates.length > 0 ? Math.max(...meet.candidates.map(c => c.points ?? 0)) : 0;
  const topCandidateBookIds = isRevealed
    ? new Set(meet.candidates.filter(c => (c.points ?? 0) === maxPoints).map(c => c.bookId))
    : new Set<string>();
  const canSelectAfterReveal = meet.phase === 'voting' && isRevealed && !meet.selectedBookId;

  return (
    <Card id="books" className="scroll-mt-20">
      <div className="flex items-center justify-between mb-4">
        <SectionTitle className="flex items-center gap-2">
          <BookOpen className="text-primary" />
          {meet.selectedBookId ? t('meetDetail.selectedBook') : t('meetDetail.bookCandidates')}
        </SectionTitle>
        {isHostOrAdmin && meet.phase === 'draft' && (
          <Button variant="quiet" onClick={() => setShowAddCandidate(!showAddCandidate)}>
            {t('meetDetail.addCandidate')}
          </Button>
        )}
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}

      {meet.selectedBookId && (
        <Inset className="mb-4 p-3 flex items-center gap-2">
          <Check className="text-primary" />
          <span className="font-bold text-ink">{meet.selectedBookTitle}</span>
        </Inset>
      )}

      {showAddCandidate && (
        <Inset as="form" onSubmit={addCandidate} className="mb-4 space-y-3">
          <div className="flex gap-2">
            <Select value={selectedBookId} onChange={e => setSelectedBookId(e.target.value)}
              className="flex-1">
              <option value="">{t('meetDetail.selectABook')}</option>
              {availableBooks.map(b => <option key={b.id} value={b.id}>{b.title} — {b.author}</option>)}
            </Select>
            <Select value={bookFilter} onChange={e => { setBookFilter(e.target.value as BookFilterValue); setSelectedBookId(''); }}
              className="w-auto">
              <option value="unread">{t('meetDetail.unread')}</option>
              <option value="read">{t('bookDetail.read')}</option>
              <option value="all">{t('meetDetail.allBooks')}</option>
            </Select>
          </div>
          <Input type="text" value={motivation} onChange={e => setMotivation(e.target.value)}
            placeholder={t('meetDetail.motivation')} />
          <div className="flex gap-2">
            <Button variant="primary" type="submit" busy={adding} disabled={!selectedBookId}>{t('common.add')}</Button>
            <Button variant="quiet" onClick={() => setShowAddCandidate(false)}>{t('common.cancel')}</Button>
          </div>
        </Inset>
      )}

      {meet.candidates.length > 0 && (
        <div className="divide-y divide-line">
          {meet.candidates.map(c => {
            const isTopCandidate = topCandidateBookIds.has(c.bookId);
            return (
              <div key={c.id} className="flex items-start justify-between gap-3 py-3">
                <div className="flex items-start gap-3">
                  <BookCover coverUrl={c.bookCoverUrl} title={c.bookTitle} size="sm" />
                  <div>
                  <div className="flex flex-wrap items-center gap-x-2">
                    <Link to={`/books/${c.bookId}`} className="font-bold text-ink hover:text-primary">{c.bookTitle}</Link>
                    {c.alreadySelectedInMeet && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted">
                        <AlertTriangle className="text-accent" /> {t('meetDetail.alreadySelected')}
                      </span>
                    )}
                    {canSelectAfterReveal && isTopCandidate && (
                      <Badge tone="primary">{t('meetDetail.topVoted')}</Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted">{t('common.by')} {c.bookAuthor}
                    {(() => { const book = books.find(b => b.id === c.bookId); return book && book.candidateCount > 1 ? ` — ${t('books.nominated', { count: book.candidateCount })}` : ''; })()}
                  </p>
                  {c.motivation && <p className="text-sm text-muted mt-1 italic">"{c.motivation}"</p>}
                  {c.readByUsers && c.readByUsers.length > 0 && (
                    <p className="text-xs text-muted mt-1">
                      {t('meetDetail.readBy', { names: c.readByUsers.map(u => u.username).join(', ') })}
                    </p>
                  )}
                  {c.points !== undefined && (
                    <p className="text-sm font-bold text-primary mt-1">{t('meetDetail.points', { count: c.points })}</p>
                  )}
                  </div>
                </div>
                <div className="flex gap-1">
                  {/* Draft: select only if single candidate */}
                  {isHostOrAdmin && canSelectInDraft && (
                    <Button variant={canSelectAfterReveal ? 'primary' : 'default'} onClick={() => selectBook(c)}>{t('meetDetail.selectThisBook')}</Button>
                  )}
                  {/* Voting revealed: select only top candidates */}
                  {isHostOrAdmin && canSelectAfterReveal && isTopCandidate && (
                    <Button variant={canSelectAfterReveal ? 'primary' : 'default'} onClick={() => selectBook(c)}>{t('meetDetail.selectThisBook')}</Button>
                  )}
                  {isHostOrAdmin && meet.phase === 'draft' && (
                    <IconButton tone="danger" onClick={() => removeCandidate(c)} label={t('meetDetail.removeCandidate')}><X /></IconButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {meet.candidates.length === 0 && !showAddCandidate && !meet.selectedBookId && (
        <p className="text-sm text-muted">{t('meetDetail.noCandidates')}</p>
      )}
      {dialog}
    </Card>
  );
}
