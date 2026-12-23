import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  /** Everything else, or context: drawn in the neutral colour instead of the app's own */
  rest?: boolean;
}

/** The longest bar stops here (percent of the row), so that its number still fits beside it. */
const LONGEST = 88;

/**
 * Amounts to compare, as the design system draws them (docs/usage.md, Charts): a name, a bar that
 * starts at zero and the number at the bar's end. One series, so the bars take the app's own
 * colour. Every number is written out, so the chart needs no table beside it.
 * Give the rows in the order they should be read: largest first, or in their natural order.
 */
export function BarList({ items, className }: { items: readonly BarListItem[]; className?: string }) {
  const { i18n } = useTranslation();
  const largest = Math.max(1, ...items.map(item => item.value));
  return (
    <dl className={cn('grid grid-cols-[fit-content(45%)_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 text-xs text-ink', className)}>
      {items.map(item => (
        <Fragment key={item.key}>
          <dt className="min-w-0 wrap-anywhere">{item.label}</dt>
          <dd className="flex items-center gap-2 tabular-nums">
            {item.value > 0 && (
              <span
                aria-hidden="true"
                data-bar={item.rest ? 'rest' : 'series'}
                className={cn('h-[18px] min-w-1 rounded-r-[4px]', item.rest ? 'bg-series-rest' : 'bg-primary')}
                style={{ flex: `0 1 ${(item.value / largest) * LONGEST}%` }}
              />
            )}
            {item.value.toLocaleString(i18n.language)}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}
