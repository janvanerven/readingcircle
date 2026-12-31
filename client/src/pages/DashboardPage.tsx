import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BookOpen, Calendar, Users, ArrowRight, Trophy, Vote } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import { meetLabel } from '@/lib/utils';
import { sceneOf } from '@/lib/season';
import { phaseBorderColors, phaseTextColors, phaseIcons } from '@/lib/phase-styles';
import type { MeetResponse, BookResponse, AggregatedRankingResponse, LatestTop5Response, MeetPhase } from '@readingcircle/shared';
import { Avatar } from '@/components/Avatar';
import { Alert, Card, EmptyState, HostScene, LinkRow, Loading, Mark, PageTitle, RankBadge, RowList, SectionTitle, TextLink, buttonVariants } from '@/components/ui';

export function DashboardPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [meets, setMeets] = useState<(MeetResponse & { label: string })[]>([]);
  const [books, setBooks] = useState<BookResponse[]>([]);
  const [aggregatedRanking, setAggregatedRanking] = useState<AggregatedRankingResponse[]>([]);
  const [latestTop5, setLatestTop5] = useState<LatestTop5Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Where Agnes is today and how to greet: chosen when the page opens and kept while it is open
  const [scene] = useState(() => sceneOf(new Date()));

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [meetsData, booksData, rankingData, latestData] = await Promise.all([
          api<(MeetResponse & { label: string })[]>('/meets'),
          api<BookResponse[]>('/books'),
          api<AggregatedRankingResponse[]>('/meets/top5/aggregate'),
          api<LatestTop5Response | null>('/meets/top5/latest'),
        ]);
        if (!cancelled) {
          setMeets(meetsData);
          setBooks(booksData);
          setAggregatedRanking(rankingData);
          setLatestTop5(latestData);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const waiting = meets.filter(m => m.todo?.length);
  const activeMeets = meets.filter(m => m.phase !== 'completed' && m.phase !== 'cancelled');


  if (loading) {
    return <Loading>{t('common.loading')}</Loading>;
  }
  if (error) {
    return <Alert>{t('common.loadError')}</Alert>;
  }

  return (
    <div className="space-y-8">
      <HostScene place={scene.place} season={scene.season}>
        <PageTitle>
          {t(`dashboard.greeting.${scene.dayPart}`, { username: user?.username })}
        </PageTitle>
        <p className="text-muted mt-1">{t('dashboard.subtitle')}</p>
      </HostScene>

      {/* What the circle is waiting for */}
      {waiting.map(meet => (
        <Card key={meet.id} className="flex flex-wrap items-center justify-between gap-4 border-primary">
          <div className="flex min-w-0 items-center gap-4">
            <Mark><Vote /></Mark>
            <div className="min-w-0">
              <SectionTitle>{t('dashboard.waitingForYou')}</SectionTitle>
              <p className="mt-0.5 text-sm text-ink">
                {t('dashboard.stillToDo', { meet: meetLabel(meet), tasks: meet.todo!.map(task => t(`reminders.task.${task}`)).join(', ') })}
              </p>
            </div>
          </div>
          <Link to={`/meets/${meet.id}`} className={buttonVariants({ variant: 'primary' })}>{t('dashboard.goVote')} <ArrowRight /></Link>
        </Card>
      ))}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="flex items-center gap-4">
          <Mark><Calendar /></Mark>
          <div>
            <div className="text-2xl font-heading font-bold text-ink">{activeMeets.length}</div>
            <div className="text-sm text-muted">{t('dashboard.activeMeets')}</div>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <Mark><BookOpen /></Mark>
          <div>
            <div className="text-2xl font-heading font-bold text-ink">{books.length}</div>
            <div className="text-sm text-muted">{t('dashboard.booksOnList')}</div>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <Mark><Users /></Mark>
          <div>
            <div className="text-2xl font-heading font-bold text-ink">
              {meets.filter(m => m.phase === 'completed').length}
            </div>
            <div className="text-sm text-muted">{t('dashboard.completedMeets')}</div>
          </div>
        </Card>
      </div>

      {/* Active Meets */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <SectionTitle>{t('dashboard.activeMeets')}</SectionTitle>
          <TextLink to="/meets" className="text-sm flex items-center gap-1">
            {t('dashboard.viewAll')} <ArrowRight />
          </TextLink>
        </div>
        {activeMeets.length === 0 ? (
          <EmptyState icon={Calendar}>
            <p>{t('dashboard.noActiveMeets')}</p>
            <TextLink to="/meets" className="text-sm mt-2 inline-block">
              {t('dashboard.createOne')}
            </TextLink>
          </EmptyState>
        ) : (
          <RowList>
            {activeMeets.map(meet => (
              <LinkRow
                key={meet.id}
                to={`/meets/${meet.id}`}
                className={phaseBorderColors[meet.phase as MeetPhase]}
              >
                <div>
                  <SectionTitle as="h3">{meetLabel(meet)}</SectionTitle>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm text-muted">
                    <span>{t('dashboard.hostedBy', { name: meet.hostUsername })}{meet.location && ` — ${meet.location}`}</span>
                    {(() => {
                      const PhaseIcon = phaseIcons[meet.phase as MeetPhase];
                      return (
                        <span className={`flex items-center gap-1 font-bold ${phaseTextColors[meet.phase as MeetPhase]}`}>
                          <PhaseIcon />
                          {t('meets.phases.' + meet.phase)}
                        </span>
                      );
                    })()}
                  </div>
                </div>
              </LinkRow>
            ))}
          </RowList>
        )}
      </div>

      {/* All-Time Group Ranking */}
      {aggregatedRanking.length > 0 && (
        <div>
          <SectionTitle className="mb-4 flex items-center gap-2">
            <Trophy className="text-primary" />
            {t('dashboard.allTimeGroupRanking')}
          </SectionTitle>
          <Card className="py-2">
            <div className="divide-y divide-line">
              {aggregatedRanking.map((r, i) => (
                <div key={r.bookId} className="flex items-center gap-3 py-2 min-h-row">
                  <RankBadge rank={i + 1} podium />
                  <BookCover coverUrl={r.bookCoverUrl} title={r.bookTitle} size="sm" />
                  <div className="flex-1 min-w-0">
                    <span className="font-bold text-ink">{r.bookTitle}</span>
                    <span className="text-sm text-muted ml-2">{t('common.by')} {r.bookAuthor}</span>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <span className="font-bold text-primary">{t('dashboard.pts', { points: r.totalPoints })}</span>
                    <span className="text-xs text-muted ml-1">{t('dashboard.appearances', { count: r.appearances })}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Latest Top 5 per Member */}
      {latestTop5 && latestTop5.userTop5s.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <SectionTitle className="flex items-center gap-2">
              <BookOpen className="text-primary" />
              {t('dashboard.latestTop5')}
            </SectionTitle>
            <TextLink to={`/meets/${latestTop5.meetId}`} className="text-sm flex items-center gap-1">
              {meetLabel(latestTop5)} <ArrowRight />
            </TextLink>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {latestTop5.userTop5s.map(ut => (
              <Card key={ut.userId}>
                <SectionTitle as="h3" className="mb-3 flex items-center gap-2"><Avatar userId={ut.userId} username={ut.username} size="sm" /> {t('dashboard.usersTop5', { name: ut.username })}</SectionTitle>
                <ol className="space-y-1.5">
                  {ut.entries.map(e => (
                    <li key={e.bookId} className="flex items-center gap-2 text-sm">
                      <RankBadge rank={e.rank} />
                      <span className="text-ink truncate">{e.bookTitle}</span>
                    </li>
                  ))}
                </ol>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
