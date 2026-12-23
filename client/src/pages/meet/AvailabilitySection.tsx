import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, toLocalDateTimeInput } from '@/lib/utils';
import { Clock, Check, X, Minus } from 'lucide-react';
import type { MeetDetailResponse } from '@readingcircle/shared';

export function AvailabilitySection({ meet, onUpdate, isHostOrAdmin }: {
  meet: MeetDetailResponse; onUpdate: () => void; isHostOrAdmin: boolean;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [showAddDate, setShowAddDate] = useState(false);
  const [error, setError] = useState('');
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

  const removeDateOption = async (optionId: string) => {
    setError('');
    try {
      await api(`/meets/${meet.id}/date-options/${optionId}`, { method: 'DELETE' });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const submitAvailability = async () => {
    setError('');
    setSubmitting(true);
    try {
      const voteArray = Object.entries(votes).map(([dateOptionId, availability]) => ({ dateOptionId, availability }));
      await api(`/meets/${meet.id}/date-votes`, { method: 'PUT', body: JSON.stringify({ votes: voteArray }) });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const selectDate = async (dateOptionId: string) => {
    setError('');
    try {
      await api(`/meets/${meet.id}/date-options/select`, {
        method: 'POST',
        body: JSON.stringify({ dateOptionId }),
      });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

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
    { value: 'available', label: t('meetDetail.available'), icon: Check, color: 'text-sage-dark bg-sage/20' },
    { value: 'not_available', label: t('meetDetail.notAvailable'), icon: X, color: 'text-red-500 bg-red-50' },
    { value: 'maybe', label: t('meetDetail.maybe'), icon: Minus, color: 'text-amber-600 bg-amber-50' },
  ];

  // In draft phase: show date management (add/remove)
  // In voting phase: show availability polling + date selection
  const isDraft = meet.phase === 'draft';
  const isVoting = meet.phase === 'voting';

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-serif font-semibold text-brown text-lg flex items-center gap-2">
          <Clock className="w-5 h-5 text-burgundy" />
          {isDraft ? t('meetDetail.dateOptions') : t('meetDetail.availabilityPoll')}
        </h2>
        {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{error}</div>}
        {isHostOrAdmin && isDraft && !meet.selectedDate && (
          <button onClick={() => {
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
          }}
            className="text-sm text-burgundy hover:text-burgundy-light font-medium">{t('meetDetail.addDate')}</button>
        )}
      </div>

      {meet.selectedDate && (
        <div className="p-3 bg-sage/10 rounded-lg border border-sage/20 mb-4">
          <div className="flex items-center gap-2">
            <Check className="w-5 h-5 text-sage-dark" />
            <span className="font-medium text-brown flex-1">{t('meetDetail.selectedDate', { date: formatDateTime(meet.selectedDate) })}</span>
            {isHostOrAdmin && isDraft && (
              <button onClick={clearSelectedDate} title={t('meetDetail.clearSelectedDate')} aria-label={t('meetDetail.clearSelectedDate')}
                className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg"><X className="w-4 h-4" /></button>
            )}
          </div>
        </div>
      )}

      {showAddDate && (
        <div className="bg-cream rounded-lg p-4 mb-4 flex gap-2">
          <input type="datetime-local" value={newDateTime} onChange={e => setNewDateTime(e.target.value)}
            className="flex-1 px-4 py-2 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30" />
          <button onClick={addDateOption} className="px-4 py-2 bg-burgundy text-white rounded-lg text-sm font-medium">{t('common.add')}</button>
        </div>
      )}

      {meet.dateOptions.length > 0 && isDraft && (
        <div className="space-y-2">
          {dateOptions.map(opt => (
            <div key={opt.id} className="flex items-center justify-between p-3 bg-cream/50 rounded-lg">
              <span className="text-sm text-brown">{formatDateTime(opt.dateTime)}</span>
              {isHostOrAdmin && (
                <div className="flex gap-1">
                  {meet.dateOptions.length === 1 && !meet.selectedDate && (
                    <button onClick={() => selectDate(opt.id)} title={t('meetDetail.selectThisDate')}
                      className="p-1.5 text-sage hover:bg-sage/20 rounded-lg"><Check className="w-4 h-4" /></button>
                  )}
                  <button onClick={() => removeDateOption(opt.id)} title={t('meetDetail.removeDateOption')}
                    className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg"><X className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {meet.dateOptions.length > 0 && isVoting && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-warm-gray">
                <th className="text-left py-2 text-brown font-medium">{t('meetDetail.dateColumn')}</th>
                {voters.map(v => (
                  <th key={v.userId} className="text-center py-2 text-brown font-medium px-2">{v.username}</th>
                ))}
                <th className="text-center py-2 text-brown font-medium">{t('meetDetail.yourVote')}</th>
                {isHostOrAdmin && <th className="w-10"></th>}
              </tr>
            </thead>
            <tbody>
              {dateOptions.map(opt => (
                <tr key={opt.id} className="border-b border-warm-gray-light">
                  <td className="py-3 text-brown">{formatDateTime(opt.dateTime)}</td>
                  {voters.map(voter => {
                    const availability = opt.votes.find(v => v.userId === voter.userId)?.availability;
                    const av = availabilityOptions.find(a => a.value === availability);
                    return (
                      <td key={voter.userId} className="text-center py-3 px-2">
                        {av ? (
                          <span title={av.label} className={`inline-flex items-center justify-center w-7 h-7 rounded-full ${av.color}`}>
                            <av.icon className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="text-brown-lighter">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="text-center py-3">
                    <select
                      value={votes[opt.id] || 'no_response'}
                      onChange={e => setVotes({ ...votes, [opt.id]: e.target.value })}
                      className="text-xs px-2 py-1 rounded border border-warm-gray bg-cream/50"
                    >
                      <option value="no_response">—</option>
                      <option value="available">{t('meetDetail.available')}</option>
                      <option value="not_available">{t('meetDetail.notAvailable')}</option>
                      <option value="maybe">{t('meetDetail.maybe')}</option>
                    </select>
                  </td>
                  {isHostOrAdmin && (
                    <td className="text-center py-3">
                      <button onClick={() => selectDate(opt.id)} title={t('meetDetail.selectThisDate')}
                        className="p-1.5 text-sage hover:bg-sage/20 rounded-lg"><Check className="w-4 h-4" /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={submitAvailability} disabled={submitting}
            className="mt-3 px-4 py-2 bg-burgundy text-white rounded-lg text-sm font-medium disabled:opacity-50">
            {submitting ? t('meetDetail.saving') : t('meetDetail.saveAvailability')}
          </button>
        </div>
      )}

      {meet.dateOptions.length === 0 && !showAddDate && (
        <p className="text-sm text-brown-light">{t('meetDetail.noDateOptions')}</p>
      )}
    </div>
  );
}
