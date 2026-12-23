import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const badgeTones = {
  neutral: 'bg-tint text-muted',
  primary: 'bg-tint text-primary',
  error: 'bg-error-tint text-error',
  solid: 'bg-primary text-on-primary',
  /** Asks the reader to look at something, without calling it an error */
  attention: 'bg-surface text-ink ring-1 ring-inset ring-accent',
};

export type BadgeTone = keyof typeof badgeTones;

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

/** A short status label. */
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold', badgeTones[tone], className)} {...props} />;
}

interface RankBadgeProps {
  rank: number;
  /** Filled for first place, tinted for second and third, outlined below that */
  podium?: boolean;
  className?: string;
}

/** A position in a ranking, as a number in a circle. */
export function RankBadge({ rank, podium = false, className }: RankBadgeProps) {
  const tone = !podium ? 'bg-tint text-primary'
    : rank === 1 ? 'bg-primary text-on-primary'
    : rank <= 3 ? 'bg-tint text-primary'
    : 'border border-line text-muted';
  return (
    <span className={cn('inline-flex items-center justify-center size-6 shrink-0 rounded-full text-xs font-bold', tone, className)}>
      {rank}
    </span>
  );
}

/** The design's "mark": an icon (or a short number) on a tinted square, to lead a card or a row. */
export function Mark({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('grid place-items-center size-[34px] shrink-0 rounded-lg bg-tint text-primary', className)} {...props} />;
}
