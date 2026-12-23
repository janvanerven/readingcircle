import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Vote, Check } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { Card, SectionTitle } from '@/components/ui';

export function VotingResultsSection({ meet }: { meet: MeetDetailResponse }) {
  const { t } = useTranslation();
  const hasVotes = meet.candidates.some(c => (c.points ?? 0) > 0);

  if (!hasVotes) {
    return (
      <Card>
        <SectionTitle className="mb-3 flex items-center gap-2">
          <Vote className="text-primary" />
          {t('meetDetail.votingResults')}
        </SectionTitle>
        <p className="text-muted text-sm">{t('meetDetail.noVotesCast')}</p>
      </Card>
    );
  }

  const sorted = [...meet.candidates].sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

  return (
    <Card>
      <SectionTitle className="mb-4 flex items-center gap-2">
        <Vote className="text-primary" />
        {t('meetDetail.votingResults')}
      </SectionTitle>
      <div className="divide-y divide-line">
        {sorted.map(c => {
          const isSelected = c.bookId === meet.selectedBookId;
          return (
            <div key={c.id} className="flex items-start justify-between py-3">
              <div className="flex items-start gap-3">
                <BookCover coverUrl={c.bookCoverUrl} title={c.bookTitle} size="sm" />
                <div>
                  <div className="flex items-center gap-2">
                    <Link to={`/books/${c.bookId}`} className="font-bold text-ink hover:text-primary">{c.bookTitle}</Link>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs text-primary font-bold">
                        <Check /> {t('meetDetail.selectedBook')}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted">{t('common.by')} {c.bookAuthor}</p>
                  {c.motivation && <p className="text-sm text-muted mt-1 italic">"{c.motivation}"</p>}
                </div>
              </div>
              <span className="text-sm font-bold text-primary whitespace-nowrap ml-3">
                {t('meetDetail.points', { count: c.points ?? 0 })}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
