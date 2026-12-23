import { cn } from '@/lib/utils';

/**
 * Hugo, who welcomes readers at the door: the design system gives the sign-in screen to him,
 * while Agnes hosts the rest. The picture is his portrait from the design system with the paper
 * cut away, framed so that the circle crops his shoulders. Decorative, so it has no text of its own.
 */
export function SignInPortrait({ className }: { className?: string }) {
  return (
    <span className={cn('block size-36 overflow-hidden rounded-full bg-tint', className)}>
      <img src="/canal-town/characters/art/hugo.webp" alt="" width={390} height={390} className="size-full" />
    </span>
  );
}
