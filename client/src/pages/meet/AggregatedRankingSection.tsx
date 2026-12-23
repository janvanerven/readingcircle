import { useTranslation } from 'react-i18next';
import { Trophy } from 'lucide-react';
import type { AggregatedRankingResponse } from '@readingcircle/shared';
import { Card, RankBadge, SectionTitle } from '@/components/ui';

export function AggregatedRankingSection({ ranking }: { ranking: AggregatedRankingResponse[] }) {
  const { t } = useTranslation();
  return (
    <Card>
      <SectionTitle className="mb-4 flex items-center gap-2">
        <Trophy className="text-primary" />
        {t('meetDetail.allTimeGroupRanking')}
      </SectionTitle>
      <div className="divide-y divide-line">
        {ranking.map((r, i) => (
          <div key={r.bookId} className="flex items-center gap-3 py-2 min-h-row">
            <RankBadge rank={i + 1} podium />
            <div className="flex-1 min-w-0">
              <span className="font-bold text-ink">{r.bookTitle}</span>
              <span className="text-sm text-muted ml-2">{t('common.by')} {r.bookAuthor}</span>
            </div>
            <div className="text-right whitespace-nowrap">
              <span className="font-bold text-primary">{t('dashboard.pts', { points: r.totalPoints })}</span>
              <span className="text-xs text-muted ml-1">{t('dashboard.appearances', { count: r.appearances })}</span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
