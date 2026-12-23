import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
}

/**
 * Amounts to compare: one row each with its name, a bar and the number. The bars share one
 * baseline and one colour, and every number is written out, so the list reads without the bars.
 * Give the rows in the order they should be read: largest first, or in their natural order.
 */
export function BarList({ items, className }: { items: readonly BarListItem[]; className?: string }) {
  const largest = Math.max(1, ...items.map(item => item.value));
  return (
    <ol className={cn('space-y-2.5', className)}>
      {items.map(item => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-1">
          <span className="truncate text-sm text-ink">{item.label}</span>
          <span className="text-sm font-bold text-ink tabular-nums text-right sm:order-3">{item.value}</span>
          <span aria-hidden="true" className="col-span-2 sm:col-span-1 sm:order-2 h-2.5">
            {item.value > 0 && (
              <span className="block h-full min-w-1 rounded-r-[4px] bg-primary" style={{ width: `${(item.value / largest) * 100}%` }} />
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
