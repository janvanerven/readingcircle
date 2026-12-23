import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { Vote, Minus, Eye } from 'lucide-react';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { VOTING_POINTS_TOTAL } from '@readingcircle/shared';

export function VotingSection({ meet, onUpdate, isHostOrAdmin }: {
  meet: MeetDetailResponse; onUpdate: () => void; isHostOrAdmin: boolean;
}) {
  const { t } = useTranslation();
  const [points, setPoints] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState('');

  // Serialised so that reloading the meet keeps unsubmitted points unless the saved votes changed
  const savedPoints = JSON.stringify(meet.candidates
    .map(c => [c.id, meet.myVotes?.find(v => v.candidateId === c.id)?.points ?? 0] as const)
    .sort(([a], [b]) => a.localeCompare(b)));

  useEffect(() => {
    // Initialize with user's existing votes or empty distribution
    setPoints(Object.fromEntries(JSON.parse(savedPoints) as [string, number][]));
    setInitialized(true);
  }, [savedPoints]);

  const totalUsed = Object.values(points).reduce((s, v) => s + v, 0);
  const remaining = VOTING_POINTS_TOTAL - totalUsed;
  const hasVoted = meet.myVotes && meet.myVotes.length > 0;

  const submitVotes = async () => {
    setError('');
    setSubmitting(true);
    try {
      const votes = Object.entries(points).map(([candidateId, pts]) => ({ candidateId, points: pts }));
      await api(`/meets/${meet.id}/votes`, { method: 'POST', body: JSON.stringify({ votes }) });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const revealScores = async () => {
    setError('');
    try {
      await api(`/meets/${meet.id}/votes/reveal`, { method: 'POST' });
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  if (meet.candidates.length === 0 || meet.selectedBookId || meet.votingPointsRevealed || !initialized) return null;

  return (
    <div className="bg-white rounded-xl border border-warm-gray p-6">
      <h2 className="font-serif font-semibold text-brown text-lg mb-4 flex items-center gap-2">
        <Vote className="w-5 h-5 text-burgundy" />
        {t('meetDetail.voteOnCandidates')}
      </h2>

      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200 mb-4">{error}</div>}

      {/* Vote status */}
      <div className="mb-4 p-3 bg-cream rounded-lg">
        <p className="text-sm font-medium text-brown mb-2">{t('meetDetail.votingStatus')}</p>
        <div className="flex flex-wrap gap-2">
          {meet.voteStatus.map(v => (
            <span key={v.userId} className={`text-xs px-2 py-0.5 ${v.hasVoted ? 'text-sage-dark font-medium' : 'text-brown-light'}`}>
              {v.username}: {v.hasVoted ? t('meetDetail.decided') : t('meetDetail.undecided')}
            </span>
          ))}
        </div>
      </div>

      {/* Point distribution */}
      <div className="space-y-3 mb-4">
        <p className="text-sm text-brown-light">
          {t('meetDetail.distributePoints', { total: VOTING_POINTS_TOTAL })}{' '}
          {t('meetDetail.remaining', { count: remaining })}
          {hasVoted && <span className="ml-2 text-sage-dark">{t('meetDetail.votesAreSaved')}</span>}
        </p>
        {meet.candidates.map(c => (
          <div key={c.id} className="flex items-center gap-3">
            <span className="text-sm text-brown flex-1 min-w-0 truncate">{c.bookTitle}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPoints({ ...points, [c.id]: Math.max(0, (points[c.id] || 0) - 1) })}
                className="w-8 h-8 rounded-lg border border-warm-gray text-brown hover:bg-warm-gray-light flex items-center justify-center"
                aria-label={t('meetDetail.decreasePoints')}>
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-8 text-center font-medium text-brown">{points[c.id] || 0}</span>
              <button onClick={() => {
                if (remaining > 0) setPoints({ ...points, [c.id]: (points[c.id] || 0) + 1 });
              }}
                className="w-8 h-8 rounded-lg border border-warm-gray text-brown hover:bg-warm-gray-light flex items-center justify-center"
                aria-label={t('meetDetail.increasePoints')}>
                +
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={submitVotes} disabled={submitting || remaining !== 0}
          className="px-4 py-2 bg-burgundy text-white rounded-lg text-sm font-medium disabled:opacity-50">
          {submitting ? t('meetDetail.submitting') : hasVoted ? t('meetDetail.updateVotes') : t('meetDetail.submitVotes')}
        </button>
        {isHostOrAdmin && !meet.votingPointsRevealed && (
          <button onClick={revealScores}
            className="px-4 py-2 border border-burgundy text-burgundy rounded-lg text-sm font-medium hover:bg-burgundy/5 flex items-center gap-1.5">
            <Eye className="w-4 h-4" /> {t('meetDetail.revealScores')}
          </button>
        )}
      </div>
    </div>
  );
}
