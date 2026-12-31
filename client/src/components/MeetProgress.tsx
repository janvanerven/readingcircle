import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, BarChart3, BookOpen, Check, CheckCircle, Circle, Mail, Pencil, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import type { MeetDetailResponse, MeetPhase } from '@readingcircle/shared';
import { Button, Inset, SectionTitle, useConfirm } from '@/components/ui';
import { cn, formatDateTime } from '@/lib/utils';
import { MeetMail, sendsMail } from '@/pages/meet/MeetMail';

const STEPS: { phase: MeetPhase; icon: LucideIcon }[] = [
  { phase: 'draft', icon: Pencil },
  { phase: 'voting', icon: BarChart3 },
  { phase: 'reading', icon: BookOpen },
  { phase: 'completed', icon: CheckCircle },
];

interface Task {
  text: string;
  done: boolean;
  /** The part of the page where it is done */
  href?: string;
}

interface MeetProgressProps {
  meet: MeetDetailResponse;
  userId: string | undefined;
  isHostOrAdmin: boolean;
  onPhaseChange: (phase: MeetPhase) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}

/**
 * Where a meet stands, what the reader has to do now, and what follows. Everything the host does to
 * the meet as a whole is here too, always behind a question that says what will happen and who gets
 * an email.
 */
export function MeetProgress({ meet, userId, isHostOrAdmin, onPhaseChange, onDelete }: MeetProgressProps) {
  const { t } = useTranslation();
  const [ask, dialog] = useConfirm();
  const current = STEPS.findIndex(step => step.phase === meet.phase);
  const hasBook = !!meet.selectedBookId;
  const hasDate = !!meet.selectedDate;
  const canVote = meet.candidates.length >= 2 || meet.dateOptions.length >= 2;

  const startVoting = () => ask({
    title: t('progress.startVotingTitle'),
    body: <>
      <p>{t('progress.startVotingMeans')}</p>
      <MeetMail meet={meet} event="voting" />
      {meet.reminderDays !== null && <p className="text-muted">{t('progress.reminderFollows', { count: meet.reminderDays })}</p>}
    </>,
    confirmLabel: t('progress.startVoting'),
    keepLabel: t('progress.keepDraft'),
    action: () => onPhaseChange('voting'),
  });

  const startReading = () => ask({
    title: t('progress.startReadingTitle', { title: meet.selectedBookTitle }),
    body: <>
      <p>{t('progress.startReadingMeans', { title: meet.selectedBookTitle, date: formatDateTime(meet.selectedDate) })}</p>
      <MeetMail meet={meet} event="reading" />
    </>,
    confirmLabel: t('progress.startReading'),
    keepLabel: t('progress.notYet'),
    action: () => onPhaseChange('reading'),
  });

  const complete = () => ask({
    title: t('progress.completeTitle'),
    body: <><p>{t('progress.completeMeans')}</p><MeetMail meet={meet} event="other" /></>,
    confirmLabel: t('progress.complete'),
    keepLabel: t('progress.notYet'),
    action: () => onPhaseChange('completed'),
  });

  const backToDraft = () => ask({
    title: t('progress.backToDraftTitle'),
    body: <><p>{t('progress.backToDraftMeans')}</p><MeetMail meet={meet} event="other" /></>,
    confirmLabel: t('meetDetail.backToDraft'),
    keepLabel: t('meetDetail.keepVotingOpen'),
    danger: true,
    action: () => onPhaseChange('draft'),
  });

  const cancel = () => ask({
    title: t('progress.cancelTitle'),
    body: <><p>{t('progress.cancelMeans')}</p><p>{t('progress.tellThemYourself')}</p><MeetMail meet={meet} event="other" /></>,
    confirmLabel: t('meetDetail.cancelMeet'),
    keepLabel: t('progress.keepMeet'),
    danger: true,
    action: () => onPhaseChange('cancelled'),
  });

  const remove = () => ask({
    title: t('progress.deleteTitle'),
    body: <><p>{t('progress.deleteMeans')}</p><MeetMail meet={meet} event="other" /></>,
    confirmLabel: t('meetDetail.deleteMeet'),
    keepLabel: t('progress.keepMeet'),
    danger: true,
    action: onDelete,
  });

  if (meet.phase === 'cancelled') {
    return (
      <Inset className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="font-bold text-ink flex items-center gap-2"><Ban className="text-muted" /> {t('progress.cancelled')}</p>
        {isHostOrAdmin && <Button variant="quietDanger" onClick={remove}><Trash2 /> {t('meetDetail.deleteMeet')}</Button>}
        {dialog}
      </Inset>
    );
  }

  const now = describeNow();

  function describeNow(): { title: string; text: string; tasks: Task[]; hostTasks: Task[]; action?: ReactNode } {
    switch (meet.phase) {
      case 'draft': {
        if (!isHostOrAdmin) {
          return { title: t('progress.draftMemberTitle', { host: meet.hostUsername }), text: t(meet.emailEnabled ? 'progress.draftMemberText' : 'progress.draftMemberTextNoMail'), tasks: [], hostTasks: [] };
        }
        if (hasBook && hasDate) {
          return {
            title: t('progress.readyToReadTitle'),
            text: t('progress.draftSkipsVote'),
            tasks: [], hostTasks: [],
            action: <><Button variant="primary" onClick={startReading}><BookOpen /> {t('progress.startReading')}</Button><MeetMail meet={meet} event="reading" /></>,
          };
        }
        return {
          title: t(canVote ? 'progress.readyToVoteTitle' : 'progress.draftHostTitle'),
          text: t(canVote ? 'progress.readyToVoteText' : 'progress.draftHostText'),
          tasks: [],
          hostTasks: [
            { text: hasBook ? t('progress.bookChosen', { title: meet.selectedBookTitle }) : t('progress.addBooks', { count: meet.candidates.length }), done: hasBook || meet.candidates.length >= 2, href: '#books' },
            { text: hasDate ? t('progress.dateChosen', { date: formatDateTime(meet.selectedDate) }) : t('progress.addDates', { count: meet.dateOptions.length }), done: hasDate || meet.dateOptions.length >= 2, href: '#dates' },
          ],
          action: <>
            <Button variant="primary" onClick={startVoting} disabled={!canVote}><BarChart3 /> {t('progress.startVoting')}</Button>
            {canVote ? <MeetMail meet={meet} event="voting" /> : <p className="text-sm text-muted">{t('meetDetail.votingNeedsOptions')}</p>}
          </>,
        };
      }
      case 'voting': {
        const tasks: Task[] = [];
        if (meet.candidates.length > 0 && !meet.votingPointsRevealed && !hasBook) {
          tasks.push({ text: t('progress.givePoints'), done: meet.myVotes.length > 0, href: '#votes' });
        }
        if (meet.dateOptions.length > 0 && !hasDate) {
          const answered = meet.dateOptions.some(o => o.votes.some(v => v.userId === userId && v.availability !== 'no_response'));
          tasks.push({ text: t('progress.giveDates'), done: answered, href: '#dates' });
        }
        const waiting = tasks.some(task => !task.done);
        const ready = hasBook && hasDate;
        const hostTasks: Task[] = !isHostOrAdmin ? [] : [
          ...(meet.candidates.length > 0 && (meet.votingPointsRevealed || !hasBook)
            ? [{ text: t('progress.revealScores'), done: meet.votingPointsRevealed, href: '#votes' }] : []),
          { text: hasBook ? t('progress.bookChosen', { title: meet.selectedBookTitle }) : t(meet.candidates.length > 0 ? 'progress.chooseBook' : 'progress.noBooks'), done: hasBook, href: '#books' },
          { text: hasDate ? t('progress.dateChosen', { date: formatDateTime(meet.selectedDate) }) : t(meet.dateOptions.length > 0 ? 'progress.chooseDate' : 'progress.noDates'), done: hasDate, href: '#dates' },
        ];
        return {
          title: waiting ? t('progress.voteTitle') : ready && isHostOrAdmin ? t('progress.readyToReadTitle') : t('progress.votedTitle'),
          text: waiting ? t('progress.voteText')
            : isHostOrAdmin ? t('progress.votedHostText')
            : t(meet.emailEnabled ? 'progress.votedMemberText' : 'progress.votedMemberTextNoMail', { host: meet.hostUsername }),
          tasks, hostTasks,
          action: isHostOrAdmin && <>
            <Button variant={ready ? 'primary' : 'default'} onClick={startReading} disabled={!ready}><BookOpen /> {t('progress.startReading')}</Button>
            {ready ? <MeetMail meet={meet} event="reading" /> : <p className="text-sm text-muted">{t('progress.readingNeeds')}</p>}
          </>,
        };
      }
      case 'reading':
        return {
          title: t('progress.readingTitle', { title: meet.selectedBookTitle }),
          text: t(isHostOrAdmin ? 'progress.readingHostText' : 'progress.readingMemberText', { date: formatDateTime(meet.selectedDate) }),
          tasks: [], hostTasks: [],
          action: isHostOrAdmin && <>
            <Button variant="primary" onClick={complete}><CheckCircle /> {t('progress.complete')}</Button>
            <MeetMail meet={meet} event="other" />
          </>,
        };
      default:
        return { title: t('progress.completedTitle'), text: t('progress.completedText'), tasks: [], hostTasks: [] };
    }
  }

  // The steps after this one, each with the email it sends
  const upcoming = ([
    current < 1 && !(hasBook && hasDate) && { text: t('progress.nextVoting'), mail: sendsMail(meet, 'voting') && t('progress.mailEveryone') },
    current < 1 && !(hasBook && hasDate) && meet.reminderDays !== null
      && { text: t('progress.nextReminder', { count: meet.reminderDays }), mail: t('progress.mailWaiting') },
    current === 1 && meet.reminders?.automaticAt
      && { text: t('progress.nextReminderOn', { date: formatDateTime(meet.reminders.automaticAt) }), mail: t('progress.mailWaiting') },
    current <= 1 && !(hasBook && hasDate) && { text: t('progress.nextChoose', { host: meet.hostUsername }), mail: false as const },
    current <= 1 && { text: t('progress.nextReading'), mail: sendsMail(meet, 'reading') && t('progress.mailEveryone') },
    current <= 2 && { text: t('progress.nextComplete'), mail: false as const },
  ] as (false | null | '' | undefined | { text: string; mail: string | false })[]).filter(step => !!step);

  const taskList = (tasks: Task[]) => (
    <ul className="space-y-1.5">
      {tasks.map(task => (
        <li key={task.text} className="flex items-start gap-2 text-sm">
          {task.done ? <CheckCircle aria-hidden="true" className="mt-px text-primary" /> : <Circle aria-hidden="true" className="mt-px text-edge" />}
          <span className={task.done ? 'text-muted' : 'text-ink'}>
            {task.href && !task.done ? <a href={task.href} className="rounded-sm font-bold text-primary underline-offset-2 hover:underline">{task.text}</a> : task.text}
            <span className="sr-only"> ({t(task.done ? 'progress.done' : 'progress.toDo')})</span>
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mt-6">
      <ol className="flex items-center" aria-label={t('progress.steps')}>
        {STEPS.map(({ phase, icon }, i) => {
          const Icon = i < current ? Check : icon;
          return (
            <li key={phase} aria-current={i === current ? 'step' : undefined} className="flex flex-1 items-center last:flex-none">
              <span className="flex flex-col items-center">
                <span className={cn('flex size-10 items-center justify-center rounded-full',
                  i < current ? 'bg-tint text-primary' : i === current ? 'bg-primary text-on-primary' : 'border border-line text-edge')}>
                  <Icon aria-hidden="true" />
                </span>
                <span className={cn('mt-1.5 text-2xs whitespace-nowrap sm:text-xs', i === current ? 'font-bold text-primary' : 'text-muted')}>
                  {t(`progress.phase.${phase}`)}
                </span>
              </span>
              {i < STEPS.length - 1 && (
                <span className={cn('mx-1 mt-5 flex-1 self-start border-t sm:mx-2', i < current ? 'border-primary' : 'border-dashed border-edge')} />
              )}
            </li>
          );
        })}
      </ol>

      <Inset className={cn('mt-5 grid gap-6 p-5', upcoming.length > 0 && 'md:grid-cols-[1fr_17rem]')}>
        <div className="space-y-4">
          <div>
            <p className="text-2xs font-bold text-primary">{t('progress.now')}</p>
            <SectionTitle>{now.title}</SectionTitle>
            <p className="mt-1 text-sm text-ink">{now.text}</p>
          </div>
          {now.tasks.length > 0 && taskList(now.tasks)}
          {now.hostTasks.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-muted">{t('progress.forHost')}</p>
              {taskList(now.hostTasks)}
            </div>
          )}
          {now.action && <div className="flex flex-col items-start gap-3">{now.action}</div>}
        </div>

        {upcoming.length > 0 && (
          <div className="border-t border-line pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <p className="mb-3 text-2xs font-bold text-primary">{t('progress.next')}</p>
            <ol className="space-y-3">
              {upcoming.map((step, i) => (
                <li key={step.text} className="flex gap-2.5 text-sm text-ink">
                  <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full border border-edge text-2xs font-bold text-muted">{i + 1}</span>
                  <span>
                    {step.text}
                    {step.mail && <span className="mt-1 flex items-center gap-1.5 text-xs font-bold text-primary"><Mail aria-hidden="true" className="size-4" /> {step.mail}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Inset>

      {isHostOrAdmin && meet.phase !== 'completed' && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-1">
          {meet.phase === 'voting' && !meet.votingPointsRevealed && (
            <Button variant="quiet" onClick={backToDraft} className="sm:mr-auto"><Undo2 /> {t('meetDetail.backToDraft')}</Button>
          )}
          <Button variant="quietDanger" onClick={cancel}><Ban /> {t('meetDetail.cancelMeet')}</Button>
          <Button variant="quietDanger" onClick={remove}><Trash2 /> {t('meetDetail.deleteMeet')}</Button>
        </div>
      )}
      {dialog}
    </div>
  );
}
