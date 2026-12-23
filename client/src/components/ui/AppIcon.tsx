import { cn } from '@/lib/utils';

/** The app's face icon from the design system. Decorative: the app name always stands next to it. */
export function AppIcon({ className }: { className?: string }) {
  return <img src="/brand/reading-circle/icon.svg" alt="" className={cn('size-7 shrink-0', className)} />;
}
