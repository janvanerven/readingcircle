import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChartColumn } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { BookResponse, MeetResponse, MemberSummaryResponse } from '@readingcircle/shared';
import { Alert, BarList, EmptyState, Loading, PageTitle, SectionTitle, type BarListItem } from '@/components/ui';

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
 * The circle in numbers, laid out as the design system asks of a report (docs/usage.md, Charts):
 * the finding in the heading with Ilse's portrait beside it, a row of figures that each say how
 * they compare, then the charts. Everything is counted here from the lists the other pages use.
 */
export function StatsPage() {
  const { t, i18n } = useTranslation();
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
  const number = (value: number) => value.toLocaleString(i18n.language);
  const completed = meets.filter(meet => meet.phase === 'completed');
  const read = books.filter(book => book.isRead);
  const thisYear = new Date().getFullYear();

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

  const groupBars = (groups: ReturnType<typeof tally>): BarListItem[] => {
    if (groups.shown.length === 0) return [];
    return [
      ...groups.shown.map(([name, count]) => ({ key: name, label: name, value: count })),
      ...(groups.other > 0 ? [{ key: ' other', label: t('stats.other'), value: groups.other, rest: true }] : []),
      ...(groups.unknown > 0 ? [{ key: ' unknown', label: t('stats.notRecorded'), value: groups.unknown, rest: true }] : []),
    ];
  };
  const byCountry = tally(read, book => book.country);
  const countries = groupBars(byCountry);
  const languages = groupBars(tally(read, book => book.originalLanguage));

  // The heading says what stands out, and only when something does: a tie is not a finding
  const [topYear, nextYear] = years.filter(year => year.value > 0).sort((a, b) => b.value - a.value);
  const [topCountry, nextCountry] = byCountry.shown;
  let finding = t('stats.title');
  if (topYear && nextYear && topYear.value > nextYear.value) {
    const soFar = Number(topYear.key) === thisYear;
    finding = t(soFar ? 'stats.finding.busiestYearSoFar' : 'stats.finding.busiestYear', { year: topYear.key, count: topYear.value });
  } else if (topCountry && nextCountry && topCountry[1] > nextCountry[1]) {
    finding = t('stats.finding.topCountry', { country: topCountry[0], count: topCountry[1] });
  }

  const figuresRow = [
    { label: t('stats.meetsHeld'), value: completed.length, compare: t('stats.thisYear', { count: completed.filter(meet => Number(meet.selectedDate?.slice(0, 4)) === thisYear).length }) },
    { label: t('stats.booksRead'), value: read.length, compare: t('stats.stillToRead', { count: books.length - read.length }) },
    { label: t('stats.members'), value: members.length, compare: t('stats.haveHosted', { count: new Set(completed.map(meet => meet.hostId)).size }) },
  ];
  const booksRead = t('stats.booksReadCount', { count: read.length });
  const charts = [
    { id: 'years', title: t('stats.meetsPerYear'), note: t('stats.meetsPerYearNote'), items: years, after: undated > 0 ? t('stats.meetsWithoutDate', { count: undated }) : undefined },
    { id: 'hosts', title: t('stats.hosts'), note: t('stats.hostsNote'), items: hosts },
    { id: 'readers', title: t('stats.readers'), note: t('stats.readersNote'), items: readers },
    { id: 'countries', title: t('stats.countries'), note: booksRead, items: countries },
    { id: 'languages', title: t('stats.languages'), note: booksRead, items: languages },
  ].filter(chart => chart.items.length > 0);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <img src="/canal-town/characters/portraits/ilse.webp" alt="" width={72} height={72} className="size-[72px] shrink-0 rounded-full" />
        <div className="min-w-0">
          <PageTitle>{finding}</PageTitle>
          <p className="text-muted mt-1">{t('stats.intro')}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 sm:gap-x-8 gap-y-5 border-b border-line pb-6">
        {figuresRow.map((figure, index) => (
          <div key={figure.label} className={cn('min-w-0 border-line', index === 1 && 'border-l pl-3 sm:pl-6', index === 2 && 'sm:border-l sm:pl-6')}>
            <div className="text-sm text-ink">{figure.label}</div>
            <div className="font-heading text-3xl font-bold text-ink">{number(figure.value)}</div>
            <div className="text-sm text-muted">{figure.compare}</div>
          </div>
        ))}
      </div>

      {charts.length === 0 ? (
        <EmptyState icon={ChartColumn}>
          <p>{t('stats.empty')}</p>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          {charts.map(chart => (
            <figure key={chart.id} aria-labelledby={`stats-${chart.id}`} className="min-w-0">
              <figcaption>
                <SectionTitle id={`stats-${chart.id}`} className="text-base">{chart.title}</SectionTitle>
                <p className="text-xs text-muted mt-0.5 mb-3">{chart.note}</p>
              </figcaption>
              <BarList items={chart.items} />
              {chart.after && <p className="text-xs text-muted mt-3">{chart.after}</p>}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
