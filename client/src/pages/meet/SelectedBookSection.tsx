import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/utils';
import { Calendar, BookOpen } from 'lucide-react';
import type { MeetDetailResponse } from '@readingcircle/shared';

export function SelectedBookSection({ meet }: { meet: MeetDetailResponse }) {
  const { t } = useTranslation();
  if (!meet.selectedBookId) return null;
  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <h2 className="font-serif font-semibold text-brown text-lg mb-3 flex items-center gap-2">
        <BookOpen className="w-5 h-5 text-sage" />
        {t('meetDetail.selectedBook')}
      </h2>
      <Link to={`/books/${meet.selectedBookId}`} className="text-burgundy hover:text-burgundy-light font-medium text-lg">
        {meet.selectedBookTitle}
      </Link>
      {meet.selectedDate && (
        <p className="text-sm text-brown-light mt-2 flex items-center gap-1">
          <Calendar className="w-4 h-4" /> {t('meetDetail.meetingOn', { date: formatDateTime(meet.selectedDate) })}
          {meet.location && <span> {t('meetDetail.atLocation', { location: meet.location })}</span>}
        </p>
      )}
    </div>
  );
}
