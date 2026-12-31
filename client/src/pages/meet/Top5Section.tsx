import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Trophy, X, ChevronUp, ChevronDown } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import type { MeetDetailResponse, BookResponse, Top5EntryResponse } from '@readingcircle/shared';
import { Alert, Button, Card, IconButton, Inset, RankBadge, SectionTitle, Select } from '@/components/ui';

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
    <Card>
      <div className="flex items-center justify-between mb-4">
        <SectionTitle className="flex items-center gap-2">
          <Trophy className="text-primary" />
          {t('meetDetail.top5Books')}
        </SectionTitle>
        <Button variant="quiet" onClick={() => {
          if (!showForm) {
            // Start from the saved ranking
            setEntries([...myEntries]
              .sort((a, b) => a.rank - b.rank)
              .map((e, i) => ({ bookId: e.bookId, rank: i + 1 })));
          }
          setShowForm(!showForm);
        }}>
          {myEntries.length > 0 ? t('meetDetail.updateMyTop5') : t('meetDetail.addMyTop5')}
        </Button>
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}

      {showForm && (
        <Inset className="mb-4 space-y-3">
          <p className="text-sm text-muted">{t('meetDetail.selectUpTo', { max: maxEntries })}</p>

          {/* Add book to ranking */}
          <Select
            value=""
            onChange={e => {
              if (!e.target.value) return;
              const nextRank = entries.length + 1;
              if (nextRank > maxEntries) return;
              setEntries([...entries, { bookId: e.target.value, rank: nextRank }]);
            }}
            disabled={entries.length >= maxEntries}
          >
            <option value="">{t('meetDetail.addToRanking')}</option>
            {eligibleBooks
              .filter(b => !entries.some(en => en.bookId === b.id))
              .sort((a, b) => a.title.localeCompare(b.title))
              .map(b => (
                <option key={b.id} value={b.id}>{b.title} — {b.author}</option>
              ))}
          </Select>

          {/* Ranked list with up/down arrows */}
          {entries
            .sort((a, b) => a.rank - b.rank)
            .map((entry, idx) => {
              const book = books.find(b => b.id === entry.bookId);
              return (
                <div key={entry.bookId} className="flex items-center gap-2 pl-2 bg-surface rounded-control border border-line">
                  <RankBadge rank={idx + 1} />
                  <span className="text-sm text-ink flex-1 min-w-0 truncate">{book ? `${book.title} — ${book.author}` : entry.bookId}</span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <IconButton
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
                      label={t('meetDetail.moveUp')}
                    >
                      <ChevronUp />
                    </IconButton>
                    <IconButton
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
                      label={t('meetDetail.moveDown')}
                    >
                      <ChevronDown />
                    </IconButton>
                    <IconButton tone="danger"
                      onClick={() => {
                        const removed = entries.filter(en => en.bookId !== entry.bookId);
                        // Re-rank remaining entries
                        const sorted = removed.sort((a, b) => a.rank - b.rank);
                        setEntries(sorted.map((en, i) => ({ ...en, rank: i + 1 })));
                      }}
                      label={t('meetDetail.remove')}
                    >
                      <X />
                    </IconButton>
                  </div>
                </div>
              );
            })}

          <Button variant="primary" onClick={submitTop5} busy={submitting} disabled={entries.length === 0}>
            {submitting ? t('meetDetail.saving') : t('meetDetail.saveTop5')}
          </Button>
        </Inset>
      )}

      {/* My entries */}
      {myEntries.length > 0 && (
        <div className="mb-4">
          <SectionTitle as="h3" className="mb-2">{t('meetDetail.yourTop5')}</SectionTitle>
          <ol className="space-y-1">
            {myEntries.sort((a, b) => a.rank - b.rank).map(e => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <RankBadge rank={e.rank} />
                <span className="text-ink">{e.bookTitle}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Others' entries */}
      {Array.from(userGroups.entries()).map(([userId, userEntries]) => (
        <div key={userId} className="mb-4 last:mb-0">
          <SectionTitle as="h3" className="mb-2 flex items-center gap-2"><Avatar userId={userEntries[0]!.userId} username={userEntries[0]!.username} size="sm" /> {t('meetDetail.usersTop5', { name: userEntries[0]?.username })}</SectionTitle>
          <ol className="space-y-1">
            {userEntries.sort((a, b) => a.rank - b.rank).map(e => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <RankBadge rank={e.rank} />
                <span className="text-ink">{e.bookTitle}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}

      {meet.top5Entries.length === 0 && !showForm && (
        <p className="text-sm text-muted">{t('meetDetail.noTop5Yet')}</p>
      )}
    </Card>
  );
}
