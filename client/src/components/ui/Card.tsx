import type { ComponentPropsWithoutRef, ElementType } from 'react';
import { cn } from '@/lib/utils';

type BoxProps<T extends ElementType> = { as?: T } & Omit<ComponentPropsWithoutRef<T>, 'as'>;

/** A self-contained task or group of facts, on the surface colour with a thin rule around it. */
export function Card<T extends ElementType = 'div'>({ as, className, ...props }: BoxProps<T>) {
  const Tag: ElementType = as ?? 'div';
  return <Tag className={cn('bg-surface border border-line rounded-card p-5', className)} {...props} />;
}

/** A tinted panel inside a card: a nested form, a quoted text, a row that should stand out. */
export function Inset<T extends ElementType = 'div'>({ as, className, ...props }: BoxProps<T>) {
  const Tag: ElementType = as ?? 'div';
  return <Tag className={cn('bg-tint rounded-control p-4', className)} {...props} />;
}
