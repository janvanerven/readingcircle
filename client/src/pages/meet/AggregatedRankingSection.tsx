import { useTranslation } from 'react-i18next';
import { Trophy } from 'lucide-react';
import type { AggregatedRankingResponse } from '@readingcircle/shared';

export function AggregatedRankingSection({ ranking }: { ranking: AggregatedRankingResponse[] }) {
  const { t } = useTranslation();
  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <h2 className="font-serif font-semibold text-brown text-lg mb-4 flex items-center gap-2">
        <Trophy className="w-5 h-5 text-sage" />
        {t('meetDetail.allTimeGroupRanking')}
      </h2>
      <div className="space-y-2">
        {ranking.map((r, i) => (
          <div key={r.bookId} className="flex items-center gap-3 p-3 bg-cream/50 rounded-lg">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
              i === 0 ? 'bg-yellow-100 text-yellow-700' :
              i === 1 ? 'bg-gray-100 text-gray-600' :
              i === 2 ? 'bg-orange-100 text-orange-700' :
              'bg-warm-gray text-brown'
            }`}>{i + 1}</span>
            <div className="flex-1 min-w-0">
              <span className="font-medium text-brown">{r.bookTitle}</span>
              <span className="text-sm text-brown-light ml-2">{t('common.by')} {r.bookAuthor}</span>
            </div>
            <div className="text-right">
              <span className="font-medium text-burgundy">{t('dashboard.pts', { points: r.totalPoints })}</span>
              <span className="text-xs text-brown-lighter ml-1">{t('dashboard.appearances', { count: r.appearances })}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
