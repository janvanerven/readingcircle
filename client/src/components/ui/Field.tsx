import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Shared by text fields, selects and text areas; `aria-invalid` turns the border to the error colour. */
export const controlClass =
  'block w-full min-h-control px-[11px] rounded-control border border-edge bg-surface text-sm text-ink placeholder:text-muted focus:border-primary aria-invalid:border-error disabled:opacity-45';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('block text-sm font-bold text-ink mb-1.5', className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(controlClass, 'cursor-pointer not-disabled:hover:bg-tint', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClass, 'py-2 resize-none', className)} {...props} />;
}
