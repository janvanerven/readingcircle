import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, meetLabel } from '@/lib/utils';
import { ArrowLeft, Calendar, MapPin, X, Trash2, Pencil } from 'lucide-react';
import { PhaseStepper } from '@/components/PhaseStepper';
import { AggregatedRankingSection } from './meet/AggregatedRankingSection';
import { AvailabilitySection } from './meet/AvailabilitySection';
import { CandidatesSection } from './meet/CandidatesSection';
import { SelectedBookSection } from './meet/SelectedBookSection';
import { MissingDateForm } from './meet/MissingDateForm';
import { Top5Section } from './meet/Top5Section';
import { VotingResultsSection } from './meet/VotingResultsSection';
import { VotingSection } from './meet/VotingSection';
import type { MeetDetailResponse, BookResponse, AggregatedRankingResponse, UserResponse } from '@readingcircle/shared';
import { Alert, Badge, Button, Card, EmptyState, IconButton, Input, Label, Loading, PageTitle, SectionTitle, Select, TextLink, Textarea } from '@/components/ui';

export function MeetDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [meet, setMeet] = useState<MeetDetailResponse | null>(null);
  const [books, setBooks] = useState<BookResponse[]>([]);
  const [aggregatedRanking, setAggregatedRanking] = useState<AggregatedRankingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ hostId: '', location: '', description: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [deleteError, setDeleteError] = useState('');

  const loadMeet = useCallback(async () => {
    const currentId = id;
    try {
      const [meetData, booksData] = await Promise.all([
        api<MeetDetailResponse>(`/meets/${currentId}`),
        api<BookResponse[]>('/books'),
      ]);
      if (currentId !== id) return;
      setMeet(meetData);
      setBooks(booksData);

      if (meetData.phase === 'completed') {
        const ranking = await api<AggregatedRankingResponse[]>('/meets/top5/aggregate');
        if (currentId !== id) return;
        setAggregatedRanking(ranking);
      }
    } catch {
      if (currentId === id) setLoadError(true);
    } finally {
      if (currentId === id) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [meetData, booksData] = await Promise.all([
          api<MeetDetailResponse>(`/meets/${id}`),
          api<BookResponse[]>('/books'),
        ]);
        if (cancelled) return;
        setMeet(meetData);
        setBooks(booksData);

        if (meetData.phase === 'completed') {
          const ranking = await api<AggregatedRankingResponse[]>('/meets/top5/aggregate');
          if (!cancelled) setAggregatedRanking(ranking);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  if (loading) return <Loading>{t('common.loading')}</Loading>;
  if (loadError) return <Alert>{t('common.loadError')}</Alert>;
  if (!meet) return <EmptyState icon={Calendar} bare>{t('meetDetail.meetNotFound')}</EmptyState>;

  const isHostOrAdmin = meet.hostId === user?.id || user?.isAdmin;

  return (
    <div className="space-y-6">
      <TextLink to="/meets" className="inline-flex items-center gap-1 text-sm">
        <ArrowLeft /> {t('meetDetail.backToMeets')}
      </TextLink>

      {/* Header */}
      <Card className="sm:p-6">
        {editing ? (
          <form onSubmit={async (e) => {
            e.preventDefault();
            setEditError('');
            setEditSaving(true);
            try {
              const body: Record<string, string> = {};
              if (editForm.hostId !== meet.hostId) body.hostId = editForm.hostId;
              if (editForm.location !== (meet.location || '')) body.location = editForm.location;
              if (editForm.description !== (meet.description || '')) body.description = editForm.description;
              await api(`/meets/${id}`, { method: 'PUT', body: JSON.stringify(body) });
              setEditing(false);
              loadMeet();
            } catch (err: unknown) {
              setEditError(err instanceof Error ? err.message : 'Failed');
            } finally {
              setEditSaving(false);
            }
          }} className="space-y-4">
            <div className="flex items-center justify-between">
              <SectionTitle>{t('meetDetail.editMeet')}</SectionTitle>
              <IconButton onClick={() => setEditing(false)} label={t('common.close')}>
                <X />
              </IconButton>
            </div>
            {editError && <Alert>{editError}</Alert>}
            <div>
              <Label>{t('meetDetail.hostLabel')}</Label>
              <Select value={editForm.hostId} onChange={e => setEditForm({ ...editForm, hostId: e.target.value })}>
                {members.map(m => <option key={m.id} value={m.id}>{m.username}</option>)}
              </Select>
            </div>
            <div>
              <Label>{t('meets.locationLabel')}</Label>
              <Input type="text" value={editForm.location} onChange={e => setEditForm({ ...editForm, location: e.target.value })}
                placeholder={t('meets.locationPlaceholder')} />
            </div>
            <div>
              <Label>{t('meets.descriptionLabel')}</Label>
              <Textarea value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                rows={3} />
            </div>
            <div className="flex gap-3">
              <Button variant="primary" type="submit" disabled={editSaving}>
                {editSaving ? t('meetDetail.saving') : t('common.save')}
              </Button>
              <Button variant="quiet" onClick={() => setEditing(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <PageTitle>{meetLabel(meet)}</PageTitle>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-muted">
                  <span>{t('meetDetail.host', { name: meet.hostUsername })}</span>
                  {meet.location && <span className="flex items-center gap-1"><MapPin /> {meet.location}</span>}
                  {meet.selectedDate && <span className="flex items-center gap-1"><Calendar /> {formatDateTime(meet.selectedDate)}</span>}
                </div>
                {meet.description && <p className="text-ink mt-3 whitespace-pre-wrap">{meet.description}</p>}
                {isHostOrAdmin && meet.phase === 'completed' && !meet.selectedDate && (
                  <MissingDateForm meetId={meet.id} onSaved={loadMeet} />
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isHostOrAdmin && meet.phase !== 'completed' && meet.phase !== 'cancelled' && (
                  <IconButton
                    onClick={async () => {
                      setEditForm({ hostId: meet.hostId, location: meet.location || '', description: meet.description || '' });
                      setEditError('');
                      try {
                        const users = await api<UserResponse[]>('/users');
                        setMembers(users.filter(u => !u.isTemporary));
                      } catch {
                        setEditError(t('common.loadError'));
                      }
                      setEditing(true);
                    }}
                    label={t('meetDetail.editMeet')}
                  >
                    <Pencil />
                  </IconButton>
                )}
              </div>
            </div>

            {/* Phase stepper / cancelled badge */}
            {meet.phase !== 'cancelled' ? (
              <PhaseStepper
                currentPhase={meet.phase}
                isHostOrAdmin={!!isHostOrAdmin}
                onPhaseChange={async (phase) => {
                  await api(`/meets/${meet.id}/phase`, { method: 'POST', body: JSON.stringify({ phase }) });
                  loadMeet();
                }}
                onDelete={async () => {
                  await api(`/meets/${meet.id}`, { method: 'DELETE' });
                  navigate('/meets');
                }}
                onCancel={async () => {
                  await api(`/meets/${meet.id}/phase`, { method: 'POST', body: JSON.stringify({ phase: 'cancelled' }) });
                  loadMeet();
                }}
                hasBookAndDate={!!meet.selectedBookId && !!meet.selectedDate}
                canStartVoting={meet.candidates.length >= 2 || meet.dateOptions.length >= 2}
                canBackToDraft={meet.phase === 'voting' && !meet.votingPointsRevealed}
                meetId={meet.id}
              />
            ) : (
              <div className="flex items-center gap-2 mt-4">
                <Badge>{t('meets.phases.cancelled')}</Badge>
                {isHostOrAdmin && (
                  <IconButton tone="danger"
                    onClick={async () => {
                      if (!confirm(t('meetDetail.confirmDelete'))) return;
                      setDeleteError('');
                      try {
                        await api(`/meets/${meet.id}`, { method: 'DELETE' });
                        navigate('/meets');
                      } catch (err: unknown) {
                        setDeleteError(err instanceof Error ? err.message : t('common.actionFailed'));
                      }
                    }}
                    label={t('meetDetail.deleteMeet')}
                  >
                    <Trash2 />
                  </IconButton>
                )}
              </div>
            )}
            {deleteError && <Alert className="mt-3">{deleteError}</Alert>}
          </>
        )}
      </Card>

      {/* Candidates: shown in draft and voting */}
      {(meet.phase === 'draft' || meet.phase === 'voting') && (
        <CandidatesSection meet={meet} books={books} isHostOrAdmin={!!isHostOrAdmin} onUpdate={loadMeet} />
      )}

      {/* Date options: shown in draft and voting */}
      {(meet.phase === 'draft' || meet.phase === 'voting') && (
        <AvailabilitySection meet={meet} onUpdate={loadMeet} isHostOrAdmin={!!isHostOrAdmin} />
      )}

      {/* Voting: shown in voting phase */}
      {meet.phase === 'voting' && (
        <VotingSection meet={meet} onUpdate={loadMeet} isHostOrAdmin={!!isHostOrAdmin} />
      )}

      {(meet.phase === 'reading' || meet.phase === 'completed') && (
        <>
          <SelectedBookSection meet={meet} />
          <VotingResultsSection meet={meet} />
          <Top5Section meet={meet} books={books} onUpdate={loadMeet} />
        </>
      )}

      {meet.phase === 'completed' && aggregatedRanking.length > 0 && (
        <AggregatedRankingSection ranking={aggregatedRanking} />
      )}
    </div>
  );
}
