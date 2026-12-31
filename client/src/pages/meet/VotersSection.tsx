import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Send, Users } from 'lucide-react';
import type { MeetDetailResponse, SendReminderResponse } from '@readingcircle/shared';
import { Avatar } from '@/components/Avatar';
import { Alert, Button, Card, MailNote, SectionTitle, useConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

/** Who has voted and who is still being waited for, with a reminder the host can send. */
export function VotersSection({ meet, userId, isHostOrAdmin, onUpdate }: {
  meet: MeetDetailResponse; userId: string | undefined; isHostOrAdmin: boolean; onUpdate: () => void;
}) {
  const { t } = useTranslation();
  const [ask, dialog] = useConfirm();
  const [result, setResult] = useState<SendReminderResponse | null>(null);
  const { reminders } = meet;
  if (!reminders) return null;

  const pending = new Map(reminders.pending.map(p => [p.userId, p.tasks]));
  const others = reminders.pending.filter(p => p.userId !== userId);

  const remind = () => {
    setResult(null);
    // The question names who gets the email, so it should not go by an old page
    onUpdate();
    ask({
      title: t('reminders.title', { count: others.length }),
      body: <>
        <MailNote sends>{t('reminders.goesTo', { names: others.map(p => p.username).join(', ') })}</MailNote>
        <p>{t('reminders.says')}</p>
        <p className="text-muted">{t('reminders.pause')}</p>
      </>,
      confirmLabel: t('reminders.send'),
      keepLabel: t('reminders.keep'),
      action: async () => {
        setResult(await api<SendReminderResponse>(`/meets/${meet.id}/reminders`, { method: 'POST' }));
        onUpdate();
      },
    });
  };

  return (
    <Card>
      <SectionTitle className="mb-1 flex items-center gap-2">
        <Users className="text-primary" /> {t('reminders.whoVoted')}
      </SectionTitle>
      <p className="mb-4 text-sm text-muted">
        {pending.size === 0 ? t('reminders.everyone') : t('reminders.waitingFor', { count: pending.size })}
      </p>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {meet.voteStatus.map(member => {
          const tasks = pending.get(member.userId);
          return (
            <li key={member.userId} className="flex min-h-row items-center gap-3 py-1.5 text-sm">
              <Avatar userId={member.userId} username={member.username} />
              <span className="min-w-0">
                <span className="font-bold text-ink">{member.username}</span>
                <span className="block text-xs text-muted">
                  {tasks ? t('reminders.stillToDo', { tasks: tasks.map(task => t(`reminders.task.${task}`)).join(', ') }) : t('reminders.ready')}
                </span>
              </span>
              {!tasks && <CheckCircle aria-hidden="true" className="ml-auto text-primary" />}
            </li>
          );
        })}
      </ul>

      {isHostOrAdmin && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          {result && (
            <Alert tone={result.failed > 0 ? 'error' : 'success'}>
              {t('reminders.sent', { count: result.sent })}
              {result.failed > 0 && ` ${t('reminders.failed', { count: result.failed })}`}
            </Alert>
          )}
          {!meet.emailEnabled ? <MailNote sends={false}>{t('mail.off')}</MailNote> : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button onClick={remind} disabled={others.length === 0}><Send /> {t('reminders.send')}</Button>
              <p className="min-w-0 flex-1 basis-60 text-xs text-muted">
                {reminders.automaticAt && <span className="block">{t('reminders.automaticOn', { date: formatDateTime(reminders.automaticAt) })}</span>}
                {reminders.lastSentAt && <span className="block">{t('reminders.lastSent', { date: formatDateTime(reminders.lastSentAt) })}</span>}
                {others.length === 0 && <span className="block">{t('reminders.nobody')}</span>}
              </p>
            </div>
          )}
        </div>
      )}
      {dialog}
    </Card>
  );
}
