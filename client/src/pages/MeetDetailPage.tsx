import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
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

  if (loading) return <div className="text-brown-light animate-pulse font-serif text-lg">{t('common.loading')}</div>;
  if (loadError) return <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{t('common.loadError')}</div>;
  if (!meet) return <div className="text-center py-12"><p className="text-brown-light">{t('meetDetail.meetNotFound')}</p></div>;

  const isHostOrAdmin = meet.hostId === user?.id || user?.isAdmin;

  return (
    <div className="space-y-6">
      <Link to="/meets" className="inline-flex items-center gap-1 text-sm text-burgundy hover:text-burgundy-light">
        <ArrowLeft className="w-4 h-4" /> {t('meetDetail.backToMeets')}
      </Link>

      {/* Header */}
      <div className="bg-white rounded-xl border border-warm-gray p-6 sm:p-8">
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
              <h2 className="font-serif font-semibold text-brown text-lg">{t('meetDetail.editMeet')}</h2>
              <button type="button" onClick={() => setEditing(false)} className="text-brown-lighter hover:text-brown" aria-label={t('common.close')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {editError && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{editError}</div>}
            <div>
              <label className="block text-sm font-medium text-brown mb-1">{t('meetDetail.hostLabel')}</label>
              <select value={editForm.hostId} onChange={e => setEditForm({ ...editForm, hostId: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-cream/50 text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition">
                {members.map(m => <option key={m.id} value={m.id}>{m.username}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-brown mb-1">{t('meets.locationLabel')}</label>
              <input type="text" value={editForm.location} onChange={e => setEditForm({ ...editForm, location: e.target.value })}
                placeholder={t('meets.locationPlaceholder')}
                className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-cream/50 text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition" />
            </div>
            <div>
              <label className="block text-sm font-medium text-brown mb-1">{t('meets.descriptionLabel')}</label>
              <textarea value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                rows={3}
                className="w-full px-4 py-2.5 rounded-lg border border-warm-gray bg-cream/50 text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition resize-none" />
            </div>
            <div className="flex gap-3">
              <button type="submit" disabled={editSaving}
                className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium disabled:opacity-50">
                {editSaving ? t('meetDetail.saving') : t('common.save')}
              </button>
              <button type="button" onClick={() => setEditing(false)}
                className="px-4 py-2 text-brown hover:bg-warm-gray-light rounded-lg text-sm">
                {t('common.cancel')}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-serif font-bold text-brown">{meetLabel(meet)}</h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-brown-light">
                  <span>{t('meetDetail.host', { name: meet.hostUsername })}</span>
                  {meet.location && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {meet.location}</span>}
                  {meet.selectedDate && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {formatDateTime(meet.selectedDate)}</span>}
                </div>
                {meet.description && <p className="text-brown mt-3 whitespace-pre-wrap">{meet.description}</p>}
                {isHostOrAdmin && meet.phase === 'completed' && !meet.selectedDate && (
                  <MissingDateForm meetId={meet.id} onSaved={loadMeet} />
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isHostOrAdmin && meet.phase !== 'completed' && meet.phase !== 'cancelled' && (
                  <button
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
                    className="p-2 text-brown-lighter hover:text-burgundy hover:bg-burgundy/5 rounded-lg transition-colors"
                    title={t('meetDetail.editMeet')}
                    aria-label={t('meetDetail.editMeet')}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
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
                <span className="text-sm px-3 py-1.5 rounded-full font-medium bg-warm-gray text-brown-light">
                  {t('meets.phases.cancelled')}
                </span>
                {isHostOrAdmin && (
                  <button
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
                    className="p-2 text-brown-lighter hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title={t('meetDetail.deleteMeet')}
                    aria-label={t('meetDetail.deleteMeet')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            {deleteError && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200 mt-3">{deleteError}</div>}
          </>
        )}
      </div>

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
