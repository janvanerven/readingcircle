import type { HTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { cn } from '@/lib/utils';

/** The one title of a page: Space Grotesk 700 at 24 px. */
export function PageTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h1 className={cn('font-heading text-2xl font-bold text-ink', className)} {...props} />;
}

interface SectionTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  /** h2 for a section (18 px), h3 for a subsection (16 px) */
  as?: 'h2' | 'h3';
}

export function SectionTitle({ as: Tag = 'h2', className, ...props }: SectionTitleProps) {
  return <Tag className={cn('font-heading font-semibold text-ink', Tag === 'h2' ? 'text-lg' : 'text-base', className)} {...props} />;
}

/** Shown while a page or a section is loading. */
export function Loading({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p role="status" className={cn('text-muted animate-pulse', className)} {...props} />;
}

/** A link inside the app, in the primary colour. */
export function TextLink({ className, ...props }: LinkProps) {
  return <Link className={cn('text-primary font-bold rounded-sm hover:underline underline-offset-2', className)} {...props} />;
}
