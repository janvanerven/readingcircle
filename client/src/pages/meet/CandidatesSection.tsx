import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { BookOpen, AlertTriangle, Check, X } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import type { MeetDetailResponse, BookResponse } from '@readingcircle/shared';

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

  const selectBook = async (bookId: string) => {
    setError('');
    try {
      await api(`/meets/${meet.id}/candidates/select`, {
        method: 'POST',
        body: JSON.stringify({ bookId }),
      });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const removeCandidate = async (candidateId: string) => {
    setError('');
    try {
      await api(`/meets/${meet.id}/candidates/${candidateId}`, { method: 'DELETE' });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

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
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-serif font-semibold text-brown text-lg flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-burgundy" />
          {meet.selectedBookId ? t('meetDetail.selectedBook') : t('meetDetail.bookCandidates')}
        </h2>
        {isHostOrAdmin && meet.phase === 'draft' && (
          <button onClick={() => setShowAddCandidate(!showAddCandidate)}
            className="text-sm text-burgundy hover:text-burgundy-light font-medium">
            {t('meetDetail.addCandidate')}
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200 mb-4">{error}</div>}

      {meet.selectedBookId && (
        <div className="p-4 bg-sage/10 rounded-lg border border-sage/20 mb-4">
          <div className="flex items-center gap-2">
            <Check className="w-5 h-5 text-sage-dark" />
            <span className="font-medium text-brown">{meet.selectedBookTitle}</span>
          </div>
        </div>
      )}

      {showAddCandidate && (
        <form onSubmit={addCandidate} className="bg-cream rounded-lg p-4 mb-4 space-y-3">
          <div className="flex gap-2">
            <select value={selectedBookId} onChange={e => setSelectedBookId(e.target.value)}
              className="flex-1 px-4 py-2.5 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 transition">
              <option value="">{t('meetDetail.selectABook')}</option>
              {availableBooks.map(b => <option key={b.id} value={b.id}>{b.title} — {b.author}</option>)}
            </select>
            <select value={bookFilter} onChange={e => { setBookFilter(e.target.value as BookFilterValue); setSelectedBookId(''); }}
              className="px-3 py-2.5 rounded-lg border border-warm-gray bg-white text-brown text-sm focus:outline-none focus:ring-2 focus:ring-burgundy/30">
              <option value="unread">{t('meetDetail.unread')}</option>
              <option value="read">{t('bookDetail.read')}</option>
              <option value="all">{t('meetDetail.allBooks')}</option>
            </select>
          </div>
          <input type="text" value={motivation} onChange={e => setMotivation(e.target.value)}
            placeholder={t('meetDetail.motivation')}
            className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 transition" />
          <div className="flex gap-2">
            <button type="submit" disabled={adding || !selectedBookId}
              className="px-4 py-2 bg-burgundy text-white rounded-lg text-sm font-medium disabled:opacity-50">{t('common.add')}</button>
            <button type="button" onClick={() => setShowAddCandidate(false)}
              className="px-4 py-2 text-brown hover:bg-warm-gray-light rounded-lg text-sm">{t('common.cancel')}</button>
          </div>
        </form>
      )}

      {meet.candidates.length > 0 && (
        <div className="space-y-3">
          {meet.candidates.map(c => {
            const isTopCandidate = topCandidateBookIds.has(c.bookId);
            return (
              <div key={c.id} className={`flex items-start justify-between p-3 rounded-lg ${
                canSelectAfterReveal && isTopCandidate ? 'bg-sage/5 border border-sage/20' : 'bg-cream/50'
              }`}>
                <div className="flex items-start gap-3">
                  <BookCover coverUrl={c.bookCoverUrl} title={c.bookTitle} size="sm" />
                  <div>
                  <div className="flex items-center gap-2">
                    <Link to={`/books/${c.bookId}`} className="font-medium text-brown hover:text-burgundy">{c.bookTitle}</Link>
                    {c.alreadySelectedInMeet && (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                        <AlertTriangle className="w-3 h-3" /> {t('meetDetail.alreadySelected')}
                      </span>
                    )}
                    {canSelectAfterReveal && isTopCandidate && (
                      <span className="text-xs text-sage-dark font-medium">{t('meetDetail.topVoted')}</span>
                    )}
                  </div>
                  <p className="text-sm text-brown-light">{t('common.by')} {c.bookAuthor}
                    {(() => { const book = books.find(b => b.id === c.bookId); return book && book.candidateCount > 1 ? ` — ${t('books.nominated', { count: book.candidateCount })}` : ''; })()}
                  </p>
                  {c.motivation && <p className="text-sm text-brown-light mt-1 italic">"{c.motivation}"</p>}
                  {c.readByUsers && c.readByUsers.length > 0 && (
                    <p className="text-xs text-sage-dark mt-1">
                      {t('meetDetail.readBy', { names: c.readByUsers.map(u => u.username).join(', ') })}
                    </p>
                  )}
                  {c.points !== undefined && (
                    <p className="text-sm font-medium text-burgundy mt-1">{t('meetDetail.points', { count: c.points })}</p>
                  )}
                  </div>
                </div>
                <div className="flex gap-1">
                  {/* Draft: select only if single candidate */}
                  {isHostOrAdmin && canSelectInDraft && (
                    <button onClick={() => selectBook(c.bookId)} title={t('meetDetail.selectThisBook')}
                      className="p-1.5 text-sage hover:bg-sage/20 rounded-lg"><Check className="w-4 h-4" /></button>
                  )}
                  {/* Voting revealed: select only top candidates */}
                  {isHostOrAdmin && canSelectAfterReveal && isTopCandidate && (
                    <button onClick={() => selectBook(c.bookId)} title={t('meetDetail.selectThisBook')}
                      className="p-1.5 text-sage hover:bg-sage/20 rounded-lg"><Check className="w-4 h-4" /></button>
                  )}
                  {isHostOrAdmin && meet.phase === 'draft' && (
                    <button onClick={() => removeCandidate(c.id)} title={t('meetDetail.removeCandidate')}
                      className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg"><X className="w-4 h-4" /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
