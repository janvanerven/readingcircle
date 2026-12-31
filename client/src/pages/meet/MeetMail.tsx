import { useTranslation } from 'react-i18next';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { MailNote } from '@/components/ui';

export type MeetEvent = 'voting' | 'reading' | 'other';

/** Whether a step of a meet emails the members. The rules are the server's, in routes/meets/core.ts. */
export function sendsMail(meet: MeetDetailResponse, event: MeetEvent): boolean {
  return meet.emailEnabled && (event === 'reading' || (event === 'voting' && !meet.votingAnnounced));
}

/** The line that says who gets an email from a step in the meet, or that nobody does. */
export function MeetMail({ meet, event, className }: { meet: MeetDetailResponse; event: MeetEvent; className?: string }) {
  const { t } = useTranslation();
  const sends = sendsMail(meet, event);
  const text = sends ? t(event === 'voting' ? 'mail.votingOpens' : 'mail.readingStarts', { count: meet.emailRecipients })
    : event === 'other' ? t('mail.none')
    : !meet.emailEnabled ? t('mail.off')
    : t('mail.votingAnnounced');
  return <MailNote sends={sends} className={className}>{text}</MailNote>;
}
