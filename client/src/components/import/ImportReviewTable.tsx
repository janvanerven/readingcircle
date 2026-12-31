import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImportJobRow, ImportRowStatus } from '@readingcircle/shared';
import { ATTENTION_STATUSES } from '@/lib/importJobs';
import { ImportReviewRow } from './ImportReviewRow';
import type { RowUpdate } from './types';
import { Button, FilterTab, FilterTabs } from '@/components/ui';

export type { RowUpdate };

const PAGE_SIZE = 50;

const STATUS_ORDER: ImportRowStatus[] = ['matched', 'ambiguous', 'not_found', 'error', 'duplicate', 'skipped', 'imported', 'pending'];

type Filter = 'attention' | 'all' | ImportRowStatus;

function matches(row: ImportJobRow, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'attention') return ATTENTION_STATUSES.includes(row.status);
  return row.status === filter;
}

function idsFor(rows: ImportJobRow[], filter: Filter) {
  return new Set(rows.filter(r => matches(r, filter)).map(r => r.id));
}

interface ImportReviewTableProps {
  rows: ImportJobRow[];
  committing: boolean;
  saving: boolean;
  onUpdateRow: (rowId: string, update: RowUpdate) => Promise<void>;
  onCommit: () => void;
  onDiscard: () => void;
}

export function ImportReviewTable({ rows, committing, saving, onUpdateRow, onCommit, onDiscard }: ImportReviewTableProps) {
  const { t } = useTranslation();
  // The visible rows are fixed when a filter is chosen, so a row does not vanish while it is being fixed
  const [view, setView] = useState<{ filter: Filter; ids: Set<string> }>(() => {
    const filter: Filter = rows.some(r => matches(r, 'attention')) ? 'attention' : 'all';
    return { filter, ids: idsFor(rows, filter) };
  });
  const [limit, setLimit] = useState(PAGE_SIZE);

  const counts: Partial<Record<ImportRowStatus, number>> = {};
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  const attention = ATTENTION_STATUSES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  const matched = counts.matched ?? 0;
  const leftOut = STATUS_ORDER.filter(s => s !== 'matched' && s !== 'imported' && counts[s]);

  const visible = rows.filter(r => view.ids.has(r.id));

  const chips: { filter: Filter; label: string; count: number }[] = [
    { filter: 'attention', label: t('importJob.needsAttention'), count: attention },
    { filter: 'all', label: t('importJob.all'), count: rows.length },
    ...STATUS_ORDER.filter(s => counts[s] || view.filter === s)
      .map(s => ({ filter: s, label: t(`importJob.status.${s}`), count: counts[s] ?? 0 })),
  ];

  return (
    <div className="space-y-3">
      <FilterTabs aria-label={t('importJob.filterLabel')}>
        {chips.map(chip => (
          <FilterTab
            key={chip.filter}
            pressed={view.filter === chip.filter}
            onClick={() => {
              setView({ filter: chip.filter, ids: idsFor(rows, chip.filter) });
              setLimit(PAGE_SIZE);
            }}
          >
            {chip.label} ({chip.count})
          </FilterTab>
        ))}
      </FilterTabs>

      {visible.length === 0 ? (
        <p className="text-sm text-muted border border-line rounded-control px-4 py-6 text-center">
          {t('importJob.noRows')}
        </p>
      ) : (
        <ul className="border border-line rounded-control divide-y divide-line">
          {visible.slice(0, limit).map(row => (
            <ImportReviewRow key={row.id} row={row} disabled={committing} onUpdateRow={onUpdateRow} />
          ))}
        </ul>
      )}

      {visible.length > limit && (
        <Button variant="quiet" onClick={() => setLimit(limit + PAGE_SIZE)} className="w-full">
          {t('importJob.showMore', { count: Math.min(PAGE_SIZE, visible.length - limit) })}
        </Button>
      )}

      <div className="border-t border-line pt-3 space-y-2">
        {leftOut.length > 0 && (
          <p className="text-sm text-muted">
            {t('importJob.willBeLeftOut', {
              list: leftOut.map(s => `${counts[s]} ${t(`importJob.status.${s}`).toLocaleLowerCase()}`).join(', '),
            })}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button variant="primary"
            onClick={onCommit}
            busy={committing}
            disabled={matched === 0 || saving}
          >
            {committing ? t('admin.importing') : t('importJob.importBooks', { count: matched })}
          </Button>
          <Button variant="quiet"
            onClick={onDiscard}
            disabled={committing}
          >
            {t('importJob.discard')}
          </Button>
        </div>
      </div>
    </div>
  );
}
