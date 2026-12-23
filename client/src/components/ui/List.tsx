import type { ComponentProps } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { cn } from '@/lib/utils';

/** A list whose rows are separated by thin rules, as the design asks for instead of a card per item. */
export function RowList({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('border-t border-line', className)} {...props} />;
}

/**
 * A row that opens something. The left edge can carry a status colour: pass a border-l-* class.
 */
export function LinkRow({ className, ...props }: LinkProps) {
  return (
    <Link
      className={cn(
        'block px-3 sm:px-4 py-3 border-b border-line border-l-4 border-l-transparent hover:bg-tint transition-colors -outline-offset-2',
        className,
      )}
      {...props}
    />
  );
}
