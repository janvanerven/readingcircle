import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatDateTime, toLocalDateTimeInput } from '@/lib/utils';
import { Clock, Check, X, Minus } from 'lucide-react';
import type { DateOptionResponse, MeetDetailResponse } from '@readingcircle/shared';
import { Alert, Badge, Button, Card, IconButton, Input, Inset, MailNote, SectionTitle, tableClass, useConfirm } from '@/components/ui';

export function AvailabilitySection({ meet, onUpdate, isHostOrAdmin }: {
  meet: MeetDetailResponse; onUpdate: () => void; isHostOrAdmin: boolean;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [showAddDate, setShowAddDate] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [ask, dialog] = useConfirm();
  const [newDateTime, setNewDateTime] = useState(() => {
    // Default to today at 19:00 local time
    const d = new Date();
    d.setHours(19, 0, 0, 0);
    return toLocalDateTimeInput(d);
  });

  // Serialised so that reloading the meet keeps unsaved choices unless the saved availability changed
  const savedAvailability = JSON.stringify(meet.dateOptions
    .map(opt => [opt.id, opt.votes.find(v => v.userId === user?.id)?.availability || 'no_response'] as const)
    .sort(([a], [b]) => a.localeCompare(b)));

  // Initialize votes from existing data for the current user
  useEffect(() => {
    setVotes(Object.fromEntries(JSON.parse(savedAvailability) as [string, string][]));
  }, [savedAvailability]);

  const addDateOption = async () => {
    if (!newDateTime) return;
    setError('');
    try {
      await api(`/meets/${meet.id}/date-options`, {
        method: 'POST',
        body: JSON.stringify({ dateTime: new Date(newDateTime).toISOString() }),
      });
      setNewDateTime('');
      setShowAddDate(false);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const removeDateOption = (option: DateOptionResponse) => ask({
    title: t('meetDetail.removeDateTitle', { date: formatDateTime(option.dateTime) }),
    body: <MailNote sends={false}>{t('mail.none')}</MailNote>,
    confirmLabel: t('meetDetail.removeDateOption'),
    keepLabel: t('meetDetail.keepDate'),
    danger: true,
    action: async () => {
      await api(`/meets/${meet.id}/date-options/${option.id}`, { method: 'DELETE' });
      onUpdate();
    },
  });

  const submitAvailability = async () => {
    setError('');
    setSubmitting(true);
    try {
      const voteArray = Object.entries(votes).map(([dateOptionId, availability]) => ({ dateOptionId, availability }));
      await api(`/meets/${meet.id}/date-votes`, { method: 'PUT', body: JSON.stringify({ votes: voteArray }) });
      setSaved(true);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const selectDate = (option: DateOptionResponse) => ask({
    title: t('meetDetail.chooseDateTitle', { date: formatDateTime(option.dateTime) }),
    body: <>
      <p>{t(meet.phase === 'draft' ? 'meetDetail.chooseDateDraftMeans' : 'meetDetail.chooseDateMeans')}</p>
      <MailNote sends={false}>{t(meet.emailEnabled ? 'mail.laterReading' : 'mail.none')}</MailNote>
    </>,
    confirmLabel: t('meetDetail.selectThisDate'),
    keepLabel: t('progress.notYet'),
    action: async () => {
      await api(`/meets/${meet.id}/date-options/select`, {
        method: 'POST',
        body: JSON.stringify({ dateOptionId: option.id }),
      });
      onUpdate();
    },
  });

  const clearSelectedDate = async () => {
    setError('');
    try {
      await api(`/meets/${meet.id}`, { method: 'PUT', body: JSON.stringify({ selectedDate: null }) });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const dateOptions = [...meet.dateOptions].sort((a, b) => Date.parse(a.dateTime) - Date.parse(b.dateTime));
  // One column per member who answered anywhere, so every row lines up with the header
  const voters = [...new Map(dateOptions.flatMap(opt => opt.votes).map(v => [v.userId, v.username])).entries()]
    .map(([userId, username]) => ({ userId, username }))
    .sort((a, b) => a.username.localeCompare(b.username));

  const availabilityOptions = [
    { value: 'available', label: t('meetDetail.available'), icon: Check, color: 'text-primary bg-tint' },
    { value: 'not_available', label: t('meetDetail.notAvailable'), icon: X, color: 'text-error bg-error-tint' },
    { value: 'maybe', label: t('meetDetail.maybe'), icon: Minus, color: 'text-ink bg-line' },
  ];

  // In draft phase: show date management (add/remove)
  // In voting phase: show availability polling + date selection
  const isDraft = meet.phase === 'draft';
  const isVoting = meet.phase === 'voting';

  return (
    <Card id="dates" className="scroll-mt-20">
      <div className="flex items-center justify-between mb-4">
        <SectionTitle className="flex items-center gap-2">
          <Clock className="text-primary" />
          {isDraft ? t('meetDetail.dateOptions') : t('meetDetail.availabilityPoll')}
        </SectionTitle>
        {isHostOrAdmin && isDraft && !meet.selectedDate && (
          <Button variant="quiet" onClick={() => {
            if (!showAddDate) {
              // Set default date: last date option + 1 day, or today at 19:00
              if (meet.dateOptions.length > 0) {
                const lastOpt = dateOptions[dateOptions.length - 1]!;
                const lastDate = new Date(lastOpt.dateTime);
                lastDate.setDate(lastDate.getDate() + 1);
                setNewDateTime(toLocalDateTimeInput(lastDate));
              } else {
                const d = new Date();
                d.setHours(19, 0, 0, 0);
                setNewDateTime(toLocalDateTimeInput(d));
              }
            }
            setShowAddDate(!showAddDate);
          }}>{t('meetDetail.addDate')}</Button>
        )}
      </div>

      {error && <Alert className="mb-4">{error}</Alert>}
      {isVoting && !meet.selectedDate && meet.dateOptions.length > 0 && (
        <p className="mb-3 text-sm text-muted">{t('meetDetail.availabilityHint')}</p>
      )}

      {meet.selectedDate && (
        <Inset className="mb-4 px-3 py-2 flex items-center gap-2 min-h-row">
          <Check className="text-primary" />
          <span className="font-bold text-ink flex-1">{t('meetDetail.selectedDate', { date: formatDateTime(meet.selectedDate) })}</span>
          {isHostOrAdmin && isDraft && (
            <IconButton tone="danger" onClick={clearSelectedDate} label={t('meetDetail.clearSelectedDate')}><X /></IconButton>
          )}
        </Inset>
      )}

      {showAddDate && (
        <Inset className="mb-4 flex gap-2">
          <Input type="datetime-local" value={newDateTime} onChange={e => setNewDateTime(e.target.value)}
            className="flex-1" />
          <Button variant="primary" onClick={addDateOption}>{t('common.add')}</Button>
        </Inset>
      )}

      {meet.dateOptions.length > 0 && isDraft && (
        <div className="divide-y divide-line">
          {dateOptions.map(opt => (
            <div key={opt.id} className="flex items-center justify-between min-h-row py-1">
              <span className="text-sm text-ink">{formatDateTime(opt.dateTime)}</span>
              {isHostOrAdmin && (
                <div className="flex gap-1">
                  {meet.dateOptions.length === 1 && !meet.selectedDate && (
                    <Button onClick={() => selectDate(opt)}>{t('meetDetail.selectThisDate')}</Button>
                  )}
                  <IconButton tone="danger" onClick={() => removeDateOption(opt)} label={t('meetDetail.removeDateOption')}><X /></IconButton>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {meet.dateOptions.length > 0 && isVoting && (
        <div className="overflow-x-auto p-1.5 -m-1.5">
          <table className={tableClass.table}>
            <thead>
              <tr>
                <th className={cn(tableClass.th, 'pl-0')}>{t('meetDetail.dateColumn')}</th>
                {voters.map(v => (
                  <th key={v.userId} className={cn(tableClass.th, 'text-center')}>{v.username}</th>
                ))}
                <th className={cn(tableClass.th, 'text-center')}>{t('meetDetail.yourVote')}</th>
                {isHostOrAdmin && <th className={cn(tableClass.th, 'w-10')}></th>}
              </tr>
            </thead>
            <tbody>
              {dateOptions.map(opt => (
                <tr key={opt.id}>
                  <td className={cn(tableClass.td, 'pl-0 text-ink')}>{formatDateTime(opt.dateTime)}</td>
                  {voters.map(voter => {
                    const availability = opt.votes.find(v => v.userId === voter.userId)?.availability;
                    const av = availabilityOptions.find(a => a.value === availability);
                    return (
                      <td key={voter.userId} className={cn(tableClass.td, 'text-center')}>
                        {av ? (
                          <span title={av.label} className={`inline-flex items-center justify-center size-7 rounded-full ${av.color}`}>
                            <av.icon className="size-4" />
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={cn(tableClass.td, 'text-center')}>
                    <span role="group" aria-label={formatDateTime(opt.dateTime)} className="inline-flex gap-1">
                      {availabilityOptions.map(({ value, label, icon: Icon, color }) => {
                        const chosen = votes[opt.id] === value;
                        return (
                          <button key={value} type="button" aria-pressed={chosen} aria-label={label} title={label}
                            onClick={() => { setSaved(false); setVotes({ ...votes, [opt.id]: chosen ? 'no_response' : value }); }}
                            className={cn('inline-flex size-control cursor-pointer items-center justify-center rounded-control border transition-colors',
                              chosen ? `${color} border-current` : 'border-edge text-muted hover:bg-tint')}>
                            <Icon />
                          </button>
                        );
                      })}
                    </span>
                  </td>
                  {isHostOrAdmin && (
                    <td className={cn(tableClass.td, 'text-center pr-0')}>
                      {opt.dateTime === meet.selectedDate
                        ? <Badge tone="primary"><Check className="size-3.5" /> {t('meetDetail.chosen')}</Badge>
                        : <Button onClick={() => selectDate(opt)}>{t('meetDetail.selectThisDate')}</Button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={submitAvailability} busy={submitting} disabled={JSON.stringify(Object.entries(votes).sort(([a], [b]) => a.localeCompare(b))) === savedAvailability}>
              {submitting ? t('meetDetail.saving') : t('meetDetail.saveAvailability')}
            </Button>
            {saved && <span role="status" className="flex items-center gap-1.5 text-sm text-ink"><Check className="text-primary" /> {t('meetDetail.availabilitySaved')}</span>}
          </div>
        </div>
      )}

      {meet.dateOptions.length === 0 && !showAddDate && (
        <p className="text-sm text-muted">{t('meetDetail.noDateOptions')}</p>
      )}
      {dialog}
    </Card>
  );
}
