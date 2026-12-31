import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { Vote, Minus, Plus, Eye, RotateCcw } from 'lucide-react';
import type { MeetDetailResponse } from '@readingcircle/shared';
import { VOTING_POINTS_TOTAL } from '@readingcircle/shared';
import { Alert, Button, Card, ConfirmDialog, IconButton, MailNote, SectionTitle } from '@/components/ui';

export function VotingSection({ meet, onUpdate, isHostOrAdmin }: {
  meet: MeetDetailResponse; onUpdate: () => void; isHostOrAdmin: boolean;
}) {
  const { t } = useTranslation();
  const [points, setPoints] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<'reveal' | 'reset' | null>(null);
  const [changing, setChanging] = useState(false);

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
  const changed = (JSON.parse(savedPoints) as [string, number][]).some(([id, value]) => (points[id] ?? 0) !== value);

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

  const changeVoting = async (action: 'reveal' | 'reset') => {
    setError('');
    setChanging(true);
    try {
      await api(`/meets/${meet.id}/votes/${action}`, { method: 'POST' });
      setConfirming(null);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setChanging(false);
    }
  };

  const ask = (action: 'reveal' | 'reset') => {
    setError('');
    setConfirming(action);
    // The confirmation names who has not voted, so it should not go by an old page
    if (action === 'reveal') onUpdate();
  };

  if (meet.candidates.length === 0 || !initialized) return null;

  if (meet.votingPointsRevealed) {
    if (!isHostOrAdmin) return null;
    return (
      <Card id="votes" className="scroll-mt-20">
        <SectionTitle className="mb-4 flex items-center gap-2">
          <Vote className="text-primary" />
          {t('meetDetail.votingClosed')}
        </SectionTitle>
        <p className="text-sm text-muted mb-4">{t('meetDetail.votingClosedHint')}</p>
        <Button onClick={() => ask('reset')}>
          <RotateCcw /> {t('meetDetail.resetVoting')}
        </Button>
        <ConfirmDialog
          open={confirming === 'reset'}
          title={t('meetDetail.resetTitle')}
          confirmLabel={t('meetDetail.resetVoting')}
          busyLabel={t('meetDetail.resetting')}
          keepLabel={t('meetDetail.keepVotes')}
          danger
          busy={changing}
          error={error}
          onConfirm={() => changeVoting('reset')}
          onClose={() => setConfirming(null)}
        >
          <p>{t('meetDetail.resetMeans')}</p>
          <p>{t('meetDetail.resetKeeps')}</p>
          <MailNote sends={false}>{meet.reminderDays ? t('mail.resetReminder', { count: meet.reminderDays }) : t('mail.none')}</MailNote>
        </ConfirmDialog>
      </Card>
    );
  }

  if (meet.selectedBookId) return null;

  const notVoted = meet.voteStatus.filter(v => !v.hasVoted).map(v => v.username);

  return (
    <Card id="votes" className="scroll-mt-20">
      <SectionTitle className="mb-4 flex items-center gap-2">
        <Vote className="text-primary" />
        {t('meetDetail.voteOnCandidates')}
      </SectionTitle>

      {error && !confirming && <Alert className="mb-4">{error}</Alert>}

      {/* Point distribution */}
      <div className="space-y-3 mb-4">
        <p className="text-sm text-muted">
          {t('meetDetail.distributePoints', { total: VOTING_POINTS_TOTAL })}{' '}
          {t('meetDetail.remaining', { count: remaining })}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.min(100, totalUsed / VOTING_POINTS_TOTAL * 100)}%` }} />
        </div>
        {meet.candidates.map(c => (
          <div key={c.id} className="flex items-center gap-3">
            <span className="text-sm text-ink flex-1 min-w-0 truncate">{c.bookTitle}</span>
            <div className="flex items-center gap-2">
              <IconButton onClick={() => setPoints({ ...points, [c.id]: Math.max(0, (points[c.id] || 0) - 1) })}
                className="border border-edge bg-surface text-ink"
                label={t('meetDetail.decreasePoints')}>
                <Minus />
              </IconButton>
              <span className="w-8 text-center font-bold text-ink">{points[c.id] || 0}</span>
              <IconButton onClick={() => {
                if (remaining > 0) setPoints({ ...points, [c.id]: (points[c.id] || 0) + 1 });
              }}
                className="border border-edge bg-surface text-ink"
                label={t('meetDetail.increasePoints')}>
                <Plus />
              </IconButton>
            </div>
          </div>
        ))}
      </div>

      {hasVoted && !changed && (
        <Alert tone="success" className="mb-4">{t('meetDetail.votesSavedNote')}</Alert>
      )}
      {remaining !== 0 && <p className="mb-3 text-sm text-muted">{t('meetDetail.pointsLeft', { count: remaining })}</p>}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={submitVotes} busy={submitting} disabled={remaining !== 0 || (hasVoted && !changed)}>
          {submitting ? t('meetDetail.submitting') : hasVoted ? t('meetDetail.updateVotes') : t('meetDetail.submitVotes')}
        </Button>
        {isHostOrAdmin && (
          <Button onClick={() => ask('reveal')}>
            <Eye /> {t('meetDetail.revealScores')}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirming === 'reveal'}
        title={t('meetDetail.revealTitle')}
        confirmLabel={t('meetDetail.revealScores')}
        busyLabel={t('meetDetail.revealing')}
        keepLabel={t('meetDetail.keepVotingOpen')}
        busy={changing}
        error={error}
        onConfirm={() => changeVoting('reveal')}
        onClose={() => setConfirming(null)}
      >
        <p className="font-bold">
          {notVoted.length > 0
            ? t('meetDetail.notVotedYet', { names: notVoted.join(', ') })
            : t('meetDetail.everyoneVoted')}
        </p>
        <p>{t('meetDetail.revealMeans')}</p>
        <p>{t('meetDetail.revealReopen')}</p>
        <MailNote sends={false}>{t('mail.none')}</MailNote>
      </ConfirmDialog>
    </Card>
  );
}
