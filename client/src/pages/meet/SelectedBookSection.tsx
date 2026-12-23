import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/utils';
import { Calendar, BookOpen } from 'lucide-react';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { Card, SectionTitle, TextLink } from '@/components/ui';

export function SelectedBookSection({ meet }: { meet: MeetDetailResponse }) {
  const { t } = useTranslation();
  if (!meet.selectedBookId) return null;
  return (
    <Card>
      <SectionTitle className="mb-3 flex items-center gap-2">
        <BookOpen className="text-primary" />
        {t('meetDetail.selectedBook')}
      </SectionTitle>
      <TextLink to={`/books/${meet.selectedBookId}`} className="text-lg">
        {meet.selectedBookTitle}
      </TextLink>
      {meet.selectedDate && (
        <p className="text-sm text-muted mt-2 flex items-center gap-1">
          <Calendar /> {t('meetDetail.meetingOn', { date: formatDateTime(meet.selectedDate) })}
          {meet.location && <span> {t('meetDetail.atLocation', { location: meet.location })}</span>}
        </p>
      )}
    </Card>
  );
}
