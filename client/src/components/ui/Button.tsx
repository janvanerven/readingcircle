import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Spinner } from './Spinner';

/**
 * The design's button recipe. Exported as a class builder too, for the few things that must look
 * like a button without being one: a link, or the label around a file input.
 */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 min-h-control px-[11px] rounded-control border text-sm font-bold whitespace-nowrap cursor-pointer transition-colors not-disabled:active:translate-y-px disabled:opacity-45 disabled:cursor-default',
  {
    variants: {
      variant: {
        /** The one main action of a task */
        primary: 'bg-primary text-on-primary border-transparent not-disabled:hover:bg-primary-hover',
        /** Any other action */
        default: 'bg-surface text-ink border-edge not-disabled:hover:bg-tint',
        /** Low-emphasis actions such as Cancel */
        quiet: 'bg-transparent text-primary border-transparent not-disabled:hover:bg-tint',
        /** Confirms something that cannot be undone */
        danger: 'bg-error text-canvas border-transparent not-disabled:hover:bg-error-hover',
        /** Offers a destructive action without drawing the eye */
        quietDanger: 'bg-transparent text-error border-transparent not-disabled:hover:bg-error-tint',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

/** Shows the design's focus ring on a label that wraps a visually hidden input. */
export const focusWithinRing = 'has-focus-visible:outline-(length:--ct-focus) has-focus-visible:outline-primary has-focus-visible:outline-offset-(--ct-offset)';

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  /** The action is running: shows a turning ring and ignores further presses, but keeps the focus */
  busy?: boolean;
}

export function Button({ variant, className, type = 'button', busy, onClick, children, ...props }: ButtonProps) {
  return (
    <button type={type} aria-busy={busy || undefined} aria-disabled={busy || undefined}
      onClick={busy ? e => e.preventDefault() : onClick}
      className={cn(buttonVariants({ variant }), busy && 'cursor-default [&>svg]:hidden', className)} {...props}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'> {
  /** What the button does; read out by screen readers and shown as a tooltip */
  label: string;
  /** A shorter tooltip, when the label has to name the thing it acts on */
  title?: string;
  tone?: 'neutral' | 'primary' | 'danger';
  children: ReactNode;
}

const iconButtonTones = {
  neutral: 'text-muted not-disabled:hover:text-primary not-disabled:hover:bg-tint',
  primary: 'text-primary not-disabled:hover:bg-tint',
  danger: 'text-muted not-disabled:hover:text-error not-disabled:hover:bg-error-tint',
};

/** A square button that shows only an icon. */
export function IconButton({ label, title = label, tone = 'neutral', className, type = 'button', children, ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title}
      className={cn(
        'inline-flex items-center justify-center size-control shrink-0 rounded-control cursor-pointer transition-colors not-disabled:active:translate-y-px disabled:opacity-45 disabled:cursor-default',
        iconButtonTones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
