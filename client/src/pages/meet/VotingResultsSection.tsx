import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Vote, Check } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import type { MeetDetailResponse } from '@readingcircle/shared';

export function VotingResultsSection({ meet }: { meet: MeetDetailResponse }) {
  const { t } = useTranslation();
  const hasVotes = meet.candidates.some(c => (c.points ?? 0) > 0);

  if (!hasVotes) {
    return (
      <div className="bg-white rounded-xl border border-warm-gray p-6">
        <h2 className="font-serif font-semibold text-brown text-lg mb-3 flex items-center gap-2">
          <Vote className="w-5 h-5 text-burgundy" />
          {t('meetDetail.votingResults')}
        </h2>
        <p className="text-brown-light text-sm">{t('meetDetail.noVotesCast')}</p>
      </div>
    );
  }

  const sorted = [...meet.candidates].sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <h2 className="font-serif font-semibold text-brown text-lg mb-4 flex items-center gap-2">
        <Vote className="w-5 h-5 text-burgundy" />
        {t('meetDetail.votingResults')}
      </h2>
      <div className="space-y-3">
        {sorted.map(c => {
          const isSelected = c.bookId === meet.selectedBookId;
          return (
            <div key={c.id} className={`flex items-start justify-between p-3 rounded-lg ${
              isSelected ? 'bg-sage/10 border border-sage/20' : 'bg-cream/50'
            }`}>
              <div className="flex items-start gap-3">
                <BookCover coverUrl={c.bookCoverUrl} title={c.bookTitle} size="sm" />
                <div>
                  <div className="flex items-center gap-2">
                    <Link to={`/books/${c.bookId}`} className="font-medium text-brown hover:text-burgundy">{c.bookTitle}</Link>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs text-sage-dark font-medium">
                        <Check className="w-3 h-3" /> {t('meetDetail.selectedBook')}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-brown-light">{t('common.by')} {c.bookAuthor}</p>
                  {c.motivation && <p className="text-sm text-brown-light mt-1 italic">"{c.motivation}"</p>}
                </div>
              </div>
              <span className="text-sm font-medium text-burgundy whitespace-nowrap ml-3">
                {t('meetDetail.points', { count: c.points ?? 0 })}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
