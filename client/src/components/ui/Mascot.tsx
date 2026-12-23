import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { seasonOf, type Place, type Season } from '@/lib/season';

/**
 * The sign-in page: Hugo, who welcomes readers at the door, stands on the quay holding out his
 * badge card, with the canal behind him in the season of the day. The design system gives the
 * sign-in screen to him, while Agnes hosts the rest. The picture is his pose from the design
 * system with the paper cut away. The scene is decoration, so it has no text of its own.
 *
 * The scene itself comes from the design system's scenes.css; where it sits on the page is
 * decided by the rc-door rules in index.css.
 */
interface SignInSceneProps {
  /** Shown in the top corner of the page, clear of the scene: the language switch */
  corner?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function SignInScene({ corner, className, children }: SignInSceneProps) {
  // Chosen when the page opens and kept, so it cannot change under the reader at midnight
  const [season] = useState(() => seasonOf(new Date()));

  return (
    <div className={cn('ct-scene rc-door', className)} data-location="quay" data-season={season}>
      <div className="ct-scene__art rc-door__art" aria-hidden="true">
        <img src="/canal-town/characters/art/hugo-badge.webp" alt="" width={248} height={725} />
      </div>
      <div className="rc-door__form">{children}</div>
      {corner && <div className="rc-door__corner">{corner}</div>}
    </div>
  );
}

/**
 * The top of the home page: Agnes, the host of Reading Circle, stands with her book in a place
 * in or around town, beside the words of welcome. The page chooses the place and the season,
 * so that its words can match them. The picture is her pose from the design system with the
 * paper cut away, and it is decoration only.
 *
 * Placed by the rc-host rules in index.css.
 */
export function HostScene({ place, season, className, children }: { place: Place; season: Season; className?: string; children: ReactNode }) {
  return (
    <section className={cn('ct-scene rc-host rounded-card border border-line', className)} data-location={place} data-season={season}>
      <div className="rc-host__words">{children}</div>
      <div className="ct-scene__art rc-host__art" aria-hidden="true">
        <span className="rc-host__figure">
          <img src="/canal-town/characters/art/agnes-reading.webp" alt="" width={278} height={734} />
        </span>
      </div>
    </section>
  );
}
