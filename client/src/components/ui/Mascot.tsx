import { cn } from '@/lib/utils';

/**
 * Hugo, who welcomes readers at the door: the design system gives the sign-in screen to him,
 * while Agnes hosts the rest. Decorative, so it has no text of its own.
 */
export function SignInPortrait({ className }: { className?: string }) {
  return (
    <img src="/canal-town/characters/art/hugo.webp" alt="" width={144} height={144}
      className={cn('size-36 rounded-full bg-white ring-[5px] ring-primary', className)} />
  );
}
