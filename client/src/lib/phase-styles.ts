import { Pencil, BarChart3, BookOpen, CheckCircle, XCircle } from 'lucide-react';
import type { MeetPhase } from '@readingcircle/shared';
import type { LucideIcon } from 'lucide-react';

export const phaseBorderColors: Record<MeetPhase, string> = {
  draft: 'border-l-edge',
  voting: 'border-l-primary',
  reading: 'border-l-accent',
  completed: 'border-l-line',
  cancelled: 'border-l-line',
};

export const phaseTextColors: Record<MeetPhase, string> = {
  draft: 'text-muted',
  voting: 'text-primary',
  reading: 'text-primary',
  completed: 'text-muted',
  cancelled: 'text-muted',
};

export const phaseDotColors: Record<MeetPhase, string> = {
  draft: 'bg-edge',
  voting: 'bg-primary',
  reading: 'bg-accent',
  completed: 'bg-muted',
  cancelled: 'bg-line',
};

export const phaseIcons: Record<MeetPhase, LucideIcon> = {
  draft: Pencil,
  voting: BarChart3,
  reading: BookOpen,
  completed: CheckCircle,
  cancelled: XCircle,
};
