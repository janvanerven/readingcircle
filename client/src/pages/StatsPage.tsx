import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookCheck, BookOpen, Calendar, ChartColumn, Users } from 'lucide-react';
import { api } from '@/lib/api';
import type { BookResponse, MeetResponse, MemberSummaryResponse } from '@readingcircle/shared';
import { Alert, BarList, Card, EmptyState, Loading, Mark, PageTitle, SectionTitle, type BarListItem } from '@/components/ui';

interface Figures {
  meets: MeetResponse[];
  books: BookResponse[];
  members: MemberSummaryResponse[];
}

/** At most this many bars in a list of groups; what is left over is added up as "Other". */
const MOST_GROUPS = 8;

/** How often each value occurs, most frequent first. Books without the value are counted apart. */
function tally(books: BookResponse[], valueOf: (book: BookResponse) => string | null) {
  const counts = new Map<string, number>();
  let unknown = 0;
  for (const book of books) {
    const value = valueOf(book)?.trim();
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    else unknown++;
  }
  const groups = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = groups.length > MOST_GROUPS ? groups.slice(0, MOST_GROUPS - 1) : groups;
  const other = groups.slice(shown.length).reduce((sum, [, count]) => sum + count, 0);
  return { shown, other, unknown };
}

/** Completed meets per year, every year from the first to the last, also the years without one. */
function meetsPerYear(completed: MeetResponse[]): BarListItem[] {
  const counts = new Map<number, number>();
  for (const meet of completed) {
    const year = Number(meet.selectedDate?.slice(0, 4));
    if (year) counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const years = [...counts.keys()];
  const items: BarListItem[] = [];
  for (let year = Math.min(...years); year <= Math.max(...years); year++) {
    items.push({ key: String(year), label: String(year), value: counts.get(year) ?? 0 });
  }
  return items;
}

/**
 * The circle in numbers, presented by Ilse: the design system gives reports and statistics to
 * her in every app. Everything is counted here from the lists the other pages already use.
 */
export function StatsPage() {
  const { t } = useTranslation();
  const [figures, setFigures] = useState<Figures | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<MeetResponse[]>('/meets'),
      api<BookResponse[]>('/books'),
      api<MemberSummaryResponse[]>('/users/profiles'),
    ])
      .then(([meets, books, members]) => { if (!cancelled) setFigures({ meets, books, members }); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, []);

  if (error) return <Alert>{t('common.loadError')}</Alert>;
  if (!figures) return <Loading>{t('common.loading')}</Loading>;

  const { meets, books, members } = figures;
  const completed = meets.filter(meet => meet.phase === 'completed');
  const read = books.filter(book => book.isRead);

  const years = meetsPerYear(completed);
  const undated = completed.filter(meet => !Number(meet.selectedDate?.slice(0, 4))).length;

  const memberBars = (count: (member: MemberSummaryResponse) => number): BarListItem[] => members
    .filter(member => count(member) > 0)
    .sort((a, b) => count(b) - count(a) || a.username.localeCompare(b.username))
    .map(member => ({
      key: member.id,
      label: <Link to={`/members/${member.id}`} className="rounded-sm hover:text-primary hover:underline underline-offset-2">{member.username}</Link>,
      value: count(member),
    }));
  const hosts = memberBars(member => member.hostCount);
  const readers = memberBars(member => member.readBookCount);

  const groupBars = (valueOf: (book: BookResponse) => string | null): BarListItem[] => {
    const { shown, other, unknown } = tally(read, valueOf);
    if (shown.length === 0) return [];
    return [
      ...shown.map(([name, count]) => ({ key: name, label: name, value: count })),
      ...(other > 0 ? [{ key: ' other', label: t('stats.other'), value: other }] : []),
      ...(unknown > 0 ? [{ key: ' unknown', label: t('stats.notRecorded'), value: unknown }] : []),
    ];
  };
  const countries = groupBars(book => book.country);
  const languages = groupBars(book => book.originalLanguage);

  const tiles = [
    { icon: Calendar, value: completed.length, label: t('stats.meetsHeld') },
    { icon: BookCheck, value: read.length, label: t('stats.booksRead') },
    { icon: BookOpen, value: books.length - read.length, label: t('stats.booksToRead') },
    { icon: Users, value: members.length, label: t('stats.members') },
  ];
  const lists = [
    { id: 'years', title: t('stats.meetsPerYear'), items: years, note: undated > 0 ? t('stats.meetsWithoutDate', { count: undated }) : undefined },
    { id: 'hosts', title: t('stats.hosts'), items: hosts },
    { id: 'readers', title: t('stats.readers'), items: readers },
    { id: 'countries', title: t('stats.countries'), items: countries },
    { id: 'languages', title: t('stats.languages'), items: languages },
  ].filter(list => list.items.length > 0);

  return (
    <div className="space-y-8">
      <div className="flex items-end gap-5">
        <img src="/canal-town/characters/helpers/ilse.webp" alt="" width={452} height={776} className="h-44 sm:h-56 w-auto shrink-0" />
        <div className="pb-2">
          <PageTitle>{t('stats.title')}</PageTitle>
          <p className="text-muted mt-2">{t('stats.intro')}</p>
          <p className="text-ink mt-3 italic">{t('stats.ilseSays')}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {tiles.map(tile => (
          <Card key={tile.label} className="flex items-center gap-4">
            <Mark><tile.icon /></Mark>
            <div>
              <div className="text-2xl font-heading font-bold text-ink">{tile.value}</div>
              <div className="text-sm text-muted">{tile.label}</div>
            </div>
          </Card>
        ))}
      </div>

      {lists.length === 0 ? (
        <EmptyState icon={ChartColumn}>
          <p>{t('stats.empty')}</p>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {lists.map(list => (
            <Card key={list.id} as="section" aria-labelledby={`stats-${list.id}`}>
              <SectionTitle id={`stats-${list.id}`} className="mb-4">{list.title}</SectionTitle>
              <BarList items={list.items} />
              {list.note && <p className="text-sm text-muted mt-4">{list.note}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
