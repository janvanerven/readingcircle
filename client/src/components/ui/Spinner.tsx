import { useEffect, useState, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** A small turning ring in the colour of the text around it, for buttons and single lines. */
export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('rc-ring size-icon shrink-0', className)} />;
}

/**
 * The design system's loaders for this app. Agnes hosts Reading Circle and Hugo keeps the door, so
 * they are the only two who appear while something is loading.
 */
export type LoaderScene = 'read' | 'recommend' | 'unlock';

const SPRITES: Record<LoaderScene, string> = {
  read: 'agnes-read',
  recommend: 'agnes-recommend',
  unlock: 'hugo-unlock',
};

const DELAY_MS = 250;

interface LoadingProps extends HTMLAttributes<HTMLDivElement> {
  scene?: LoaderScene;
  /** One line with a small ring, for a section inside a page */
  inline?: boolean;
}

/** Shown while a page or a section is loading. The words are the message; the picture is decoration. */
export function Loading({ scene = 'read', inline = false, className, children, ...props }: LoadingProps) {
  // Most pages load faster than anyone can see; the picture only comes in when there is a wait
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(true), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (inline) {
    return <div role="status" className={cn('flex items-center gap-2 text-sm text-muted', className)} {...props}><Spinner /> {children}</div>;
  }
  return (
    <div role="status" className={cn('flex flex-col items-center gap-4 py-12 text-center text-muted transition-opacity duration-300', waiting ? 'opacity-100' : 'opacity-0', className)} {...props}>
      {waiting && (
        <span className="rc-loader" aria-hidden="true">
          <span className={cn('rc-loader__figure', scene === 'read' ? 'rc-loader__figure--pages' : 'rc-loader__figure--turn')}
            style={{ backgroundImage: `url(/canal-town/characters/loaders/${SPRITES[scene]}.webp)` }} />
        </span>
      )}
      <span>{children}</span>
    </div>
  );
}
