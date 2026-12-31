import type { ReactNode } from 'react';
import { Mail, MailX } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MailNoteProps {
  /** Whether the action beside this note sends email */
  sends: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Says whether an action sends email, and to whom. It looks the same everywhere, so that a reader
 * learns to spot it: a framed envelope when mail goes out, a quiet line when none does.
 */
export function MailNote({ sends, className, children }: MailNoteProps) {
  const Icon = sends ? Mail : MailX;
  return (
    <p className={cn('flex items-start gap-2 text-sm', sends
      ? 'rounded-control border border-accent bg-surface px-3 py-2 text-ink'
      : 'text-muted', className)}>
      <Icon aria-hidden="true" className={cn('mt-px', sends && 'text-primary')} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
