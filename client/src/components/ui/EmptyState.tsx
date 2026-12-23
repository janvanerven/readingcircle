import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { seasonOf } from '@/lib/season';
import { Card } from './Card';

interface EmptyStateProps {
  icon: LucideIcon;
  /** Without a card around it, for use inside another card or straight on the page */
  bare?: boolean;
  /**
   * A place in town to show behind the words, in the season of the day, with Teun the library
   * volunteer standing in it. For lists that are really empty, not for errors or empty searches.
   */
  scene?: 'terrace' | 'quay';
  className?: string;
  children: ReactNode;
}

/** What a list shows when it has nothing in it. */
export function EmptyState({ icon: Icon, bare = false, scene, className, children }: EmptyStateProps) {
  // Chosen when the empty state opens and kept, so it cannot change under the reader at midnight
  const [season] = useState(() => seasonOf(new Date()));

  if (scene) {
    // The scene itself is styled by the design system's scenes.css, linked in index.html
    return (
      <section className={cn('ct-scene rounded-card border border-line', className)} data-location={scene} data-season={season}>
        <div className="px-6 pt-8 pb-2 text-muted">{children}</div>
        <div className="ct-scene__art" aria-hidden="true">
          <img className="solo junior" src="/canal-town/characters/helpers/teun.webp" alt="" />
        </div>
      </section>
    );
  }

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
