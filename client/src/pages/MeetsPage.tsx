import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { Calendar, Plus, MapPin } from 'lucide-react';
import { formatDateTime, meetLabel } from '@/lib/utils';
import { phaseBorderColors, phaseTextColors, phaseIcons } from '@/lib/phase-styles';
import type { MeetResponse, MeetPhase } from '@readingcircle/shared';
import { Avatar } from '@/components/Avatar';
import { Alert, Badge, Button, Card, EmptyState, Input, Label, LinkRow, Loading, MailNote, PageTitle, RowList, SectionTitle, Textarea } from '@/components/ui';

type MeetWithLabel = MeetResponse & { label: string };

export function MeetsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [meets, setMeets] = useState<MeetWithLabel[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api<MeetWithLabel[]>('/meets');
        if (!cancelled) setMeets(data);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const meet = await api<MeetWithLabel>('/meets', {
        method: 'POST',
        body: JSON.stringify({ location: location || undefined, description: description || undefined }),
      });
      navigate(`/meets/${meet.id}`);
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create meet');
    } finally {
      setCreating(false);
    }
  };

  const phaseOrder = ['draft', 'voting', 'reading', 'completed', 'cancelled'];

  if (loading) {
    return <Loading>{t('meets.loadingMeets')}</Loading>;
  }
  if (loadError) {
    return <Alert>{t('common.loadError')}</Alert>;
  }

  const groupedMeets = phaseOrder
    .map(phase => ({
      phase,
      meets: meets
        .filter(m => m.phase === phase)
        .sort((a, b) => {
          // Sort by selectedDate descending (newest first), nulls last
          if (a.selectedDate && b.selectedDate) return b.selectedDate.localeCompare(a.selectedDate);
          if (a.selectedDate) return -1;
          if (b.selectedDate) return 1;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    }))
    .filter(g => g.meets.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageTitle>{t('meets.title')}</PageTitle>
        <Button variant="primary"
          onClick={() => setShowCreate(!showCreate)}
        >
          <Plus />
          {t('meets.createMeet')}
        </Button>
      </div>

      {showCreate && (
        <Card as="form" onSubmit={handleCreate} className="space-y-4">
          <SectionTitle as="h3">{t('meets.createNewMeet')}</SectionTitle>
          <div className="space-y-2">
            <p className="text-sm text-muted">{t('meets.createMeans')}</p>
            <MailNote sends={false}>{t('mail.noneDraft')}</MailNote>
          </div>
          {createError && <Alert>{createError}</Alert>}
          <div>
            <Label htmlFor="meet-location">{t('meets.locationLabel')}</Label>
            <Input
              id="meet-location"
              type="text"
              value={location}
              onChange={e => setLocation(e.target.value)}
              placeholder={t('meets.locationPlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="meet-description">{t('meets.descriptionLabel')}</Label>
            <Textarea
              id="meet-description"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={2}
            />
          </div>
          <div className="flex gap-3">
            <Button variant="primary" type="submit" busy={creating}>
              {creating ? t('meets.creating') : t('meets.create')}
            </Button>
            <Button variant="quiet" onClick={() => setShowCreate(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </Card>
      )}

      {groupedMeets.length === 0 ? (
        <EmptyState icon={Calendar} scene="quay">{t('meets.noMeetsYet')}</EmptyState>
      ) : (
        groupedMeets.map(group => (
          <div key={group.phase}>
            <SectionTitle className="mb-3">{t(`meets.phases.${group.phase}`)}</SectionTitle>
            <RowList>
              {group.meets.map(meet => (
                <LinkRow
                  key={meet.id}
                  to={`/meets/${meet.id}`}
                  className={phaseBorderColors[meet.phase as MeetPhase]}
                >
                  <div className="min-w-0">
                    <SectionTitle as="h3">{meetLabel(meet)}</SectionTitle>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm text-muted">
                      <span className="flex items-center gap-1.5">
                        <Avatar userId={meet.hostId} username={meet.hostUsername} size="sm" /> {t('meets.host', { name: meet.hostUsername })}
                      </span>
                      {meet.location && (
                        <span className="flex items-center gap-1">
                          <MapPin /> {meet.location}
                        </span>
                      )}
                      {meet.selectedDate && <span>{formatDateTime(meet.selectedDate)}</span>}
                      {(() => {
                        const PhaseIcon = phaseIcons[meet.phase as MeetPhase];
                        return (
                          <span className={`flex items-center gap-1 font-bold ${phaseTextColors[meet.phase as MeetPhase]}`}>
                            <PhaseIcon />
                            {t(`meets.phases.${meet.phase}`)}
                          </span>
                        );
                      })()}
                      {!!meet.todo?.length && <Badge tone="attention">{t('meets.yourTurn')}</Badge>}
                    </div>
                  </div>
                </LinkRow>
              ))}
            </RowList>
          </div>
        ))
      )}
    </div>
  );
}
