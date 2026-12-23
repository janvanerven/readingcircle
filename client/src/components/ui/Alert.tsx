import type { HTMLAttributes } from 'react';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

const tones = {
  error: { box: 'border-error/40 bg-error-tint text-error', icon: CircleAlert, iconClass: '', role: 'alert' },
  success: { box: 'border-primary/30 bg-tint text-ink', icon: CircleCheck, iconClass: 'text-primary', role: 'status' },
  info: { box: 'border-line bg-tint text-ink', icon: Info, iconClass: 'text-muted', role: undefined },
} as const;

interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: keyof typeof tones;
  /** Leave the icon out when the alert holds more than a message, such as a confirmation with buttons */
  icon?: boolean;
}

/** A message about something that happened: an error, a success, or a note. */
export function Alert({ tone = 'error', icon = true, className, children, ...props }: AlertProps) {
  const { box, icon: Icon, iconClass, role } = tones[tone];
  return (
    <div role={role} className={cn('flex items-start gap-2 rounded-control border px-3 py-2 text-sm', box, className)} {...props}>
      {icon && <Icon aria-hidden="true" className={cn('mt-px', iconClass)} />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
