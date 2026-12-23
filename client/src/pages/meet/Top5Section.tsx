import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Trophy, X, ChevronUp, ChevronDown } from 'lucide-react';
import type { MeetDetailResponse, BookResponse, Top5EntryResponse } from '@readingcircle/shared';

export function Top5Section({ meet, books, onUpdate }: { meet: MeetDetailResponse; books: BookResponse[]; onUpdate: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [entries, setEntries] = useState<{ bookId: string; rank: number }[]>([]);
  const [eligibleBookIds, setEligibleBookIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const allMeets = await api<{ id: string; phase: string; selectedBookId: string | null }[]>('/meets');
        const validBookIds = new Set(
          allMeets
            .filter(m => (m.phase === 'completed' || m.phase === 'reading') && m.selectedBookId)
            .map(m => m.selectedBookId!)
        );
        if (!cancelled) setEligibleBookIds(validBookIds);
      } catch {
        if (!cancelled) setError(t('common.loadError'));
      }
    }
    load();
    return () => { cancelled = true; };
  }, [t]);

  const eligibleBooks = books.filter(b => eligibleBookIds.has(b.id));

  const myEntries = meet.top5Entries.filter(e => e.userId === user?.id);
  const otherEntries = meet.top5Entries.filter(e => e.userId !== user?.id);

  // Group by user
  const userGroups = new Map<string, Top5EntryResponse[]>();
  otherEntries.forEach(e => {
    const list = userGroups.get(e.userId) || [];
    list.push(e);
    userGroups.set(e.userId, list);
  });

  const submitTop5 = async () => {
    setError('');
    setSubmitting(true);
    try {
      await api(`/meets/${meet.id}/top5`, { method: 'POST', body: JSON.stringify({ entries }) });
      setShowForm(false);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const maxEntries = Math.min(5, eligibleBooks.length);

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-serif font-semibold text-brown text-lg flex items-center gap-2">
          <Trophy className="w-5 h-5 text-burgundy" />
          {t('meetDetail.top5Books')}
        </h2>
        <button onClick={() => {
          if (!showForm) {
            // Start from the saved ranking
            setEntries([...myEntries]
              .sort((a, b) => a.rank - b.rank)
              .map((e, i) => ({ bookId: e.bookId, rank: i + 1 })));
          }
          setShowForm(!showForm);
        }} className="text-sm text-burgundy hover:text-burgundy-light font-medium">
          {myEntries.length > 0 ? t('meetDetail.updateMyTop5') : t('meetDetail.addMyTop5')}
        </button>
      </div>

      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200 mb-4">{error}</div>}

      {showForm && (
        <div className="bg-cream rounded-lg p-4 mb-4 space-y-3">
          <p className="text-sm text-brown-light">{t('meetDetail.selectUpTo', { max: maxEntries })}</p>

          {/* Add book to ranking */}
          <select
            value=""
            onChange={e => {
              if (!e.target.value) return;
              const nextRank = entries.length + 1;
              if (nextRank > maxEntries) return;
              setEntries([...entries, { bookId: e.target.value, rank: nextRank }]);
            }}
            disabled={entries.length >= maxEntries}
            className="w-full px-3 py-2 rounded-lg border border-warm-gray bg-white text-brown text-sm focus:outline-none focus:ring-2 focus:ring-burgundy/30"
          >
            <option value="">{t('meetDetail.addToRanking')}</option>
            {eligibleBooks
              .filter(b => !entries.some(en => en.bookId === b.id))
              .sort((a, b) => a.title.localeCompare(b.title))
              .map(b => (
                <option key={b.id} value={b.id}>{b.title} — {b.author}</option>
              ))}
          </select>

          {/* Ranked list with up/down arrows */}
          {entries
            .sort((a, b) => a.rank - b.rank)
            .map((entry, idx) => {
              const book = books.find(b => b.id === entry.bookId);
              return (
                <div key={entry.bookId} className="flex items-center gap-2 p-2 bg-white rounded-lg border border-warm-gray-light">
                  <span className="w-6 h-6 rounded-full bg-burgundy text-white text-xs flex items-center justify-center font-medium flex-shrink-0">{idx + 1}</span>
                  <span className="text-sm text-brown flex-1 min-w-0 truncate">{book ? `${book.title} — ${book.author}` : entry.bookId}</span>
                  <div className="flex items-center gap-0.5 flex-shrink-0">
                    <button
                      onClick={() => {
                        if (idx === 0) return;
                        const sorted = [...entries].sort((a, b) => a.rank - b.rank);
                        const prev = sorted[idx - 1]!;
                        setEntries(entries.map(en =>
                          en.bookId === entry.bookId ? { ...en, rank: prev.rank } :
                          en.bookId === prev.bookId ? { ...en, rank: entry.rank } : en
                        ));
                      }}
                      disabled={idx === 0}
                      className="p-1 text-brown-lighter hover:text-burgundy disabled:opacity-30"
                      title={t('meetDetail.moveUp')}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (idx === entries.length - 1) return;
                        const sorted = [...entries].sort((a, b) => a.rank - b.rank);
                        const next = sorted[idx + 1]!;
                        setEntries(entries.map(en =>
                          en.bookId === entry.bookId ? { ...en, rank: next.rank } :
                          en.bookId === next.bookId ? { ...en, rank: entry.rank } : en
                        ));
                      }}
                      disabled={idx === entries.length - 1}
                      className="p-1 text-brown-lighter hover:text-burgundy disabled:opacity-30"
                      title={t('meetDetail.moveDown')}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        const removed = entries.filter(en => en.bookId !== entry.bookId);
                        // Re-rank remaining entries
                        const sorted = removed.sort((a, b) => a.rank - b.rank);
                        setEntries(sorted.map((en, i) => ({ ...en, rank: i + 1 })));
                      }}
                      className="p-1 text-red-400 hover:text-red-600"
                      title={t('meetDetail.remove')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}

          <button onClick={submitTop5} disabled={submitting || entries.length === 0}
            className="px-4 py-2 bg-burgundy text-white rounded-lg text-sm font-medium disabled:opacity-50">
            {submitting ? t('meetDetail.saving') : t('meetDetail.saveTop5')}
          </button>
        </div>
      )}

      {/* My entries */}
      {myEntries.length > 0 && (
        <div className="mb-4">
          <h3 className="text-sm font-medium text-brown mb-2">{t('meetDetail.yourTop5')}</h3>
          <ol className="space-y-1">
            {myEntries.sort((a, b) => a.rank - b.rank).map(e => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <span className="w-5 h-5 rounded-full bg-burgundy/10 text-burgundy text-xs flex items-center justify-center font-medium">{e.rank}</span>
                <span className="text-brown">{e.bookTitle}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Others' entries */}
      {Array.from(userGroups.entries()).map(([userId, userEntries]) => (
        <div key={userId} className="mb-4 last:mb-0">
          <h3 className="text-sm font-medium text-brown mb-2">{t('meetDetail.usersTop5', { name: userEntries[0]?.username })}</h3>
          <ol className="space-y-1">
            {userEntries.sort((a, b) => a.rank - b.rank).map(e => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <span className="w-5 h-5 rounded-full bg-warm-gray text-brown text-xs flex items-center justify-center font-medium">{e.rank}</span>
                <span className="text-brown">{e.bookTitle}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}

      {meet.top5Entries.length === 0 && !showForm && (
        <p className="text-sm text-brown-light">{t('meetDetail.noTop5Yet')}</p>
      )}
    </div>
  );
}
