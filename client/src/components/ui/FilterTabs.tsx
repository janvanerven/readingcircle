import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * The design's view filter: a row of buttons of which the pressed one is underlined. These are
 * grouped toggle buttons (aria-pressed), not a tab list with panels.
 */
export function FilterTabs({ className, ...props }: ComponentProps<'div'>) {
  return <div role="group" className={cn('flex flex-wrap gap-x-5 border-b border-line', className)} {...props} />;
}

interface FilterTabProps extends Omit<ComponentProps<'button'>, 'aria-pressed'> {
  pressed: boolean;
}

export function FilterTab({ pressed, className, type = 'button', ...props }: FilterTabProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      className={cn(
        'min-h-[42px] px-px -mb-px border-b-2 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors',
        pressed ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-primary',
        className,
      )}
      {...props}
    />
  );
}
