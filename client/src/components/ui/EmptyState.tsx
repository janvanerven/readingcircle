import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card } from './Card';

interface EmptyStateProps {
  icon: LucideIcon;
  /** Without a card around it, for use inside another card or straight on the page */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}

/** What a list shows when it has nothing in it. */
export function EmptyState({ icon: Icon, bare = false, className, children }: EmptyStateProps) {
  const content = (
    <>
      <Icon aria-hidden="true" className="size-8 text-edge mx-auto mb-3" />
      <div className="text-muted">{children}</div>
    </>
  );
  return bare
    ? <div className={cn('text-center py-8', className)}>{content}</div>
    : <Card className={cn('p-8 text-center', className)}>{content}</Card>;
}
