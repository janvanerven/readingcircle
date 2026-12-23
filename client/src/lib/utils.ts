import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import i18n from '../i18n';

// The design-token names from index.css, so that e.g. size-11 overrides size-control
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['control', 'card'],
      spacing: ['control', 'row', 'icon'],
      text: ['2xs'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function getLocale(): string {
  return i18n.language === 'nl' ? 'nl-NL' : 'en-GB';
}

/** The name a meet goes by, in the reader's language. */
export function meetLabel(meet: { hostUsername: string; selectedBookTitle: string | null }): string {
  return meet.selectedBookTitle
    ? i18n.t('meets.labelWithBook', { title: meet.selectedBookTitle, host: meet.hostUsername })
    : i18n.t('meets.labelNoBook', { host: meet.hostUsername });
}

export function formatDate(isoString: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  return new Intl.DateTimeFormat(getLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(isoString: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  return new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

/** Format a Date as a value for <input type="datetime-local"> without UTC conversion */
export function toLocalDateTimeInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Offers a file for saving, as if the user had clicked a download link. */
export function downloadBlob(content: Blob | string, filename: string, type = 'application/octet-stream') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Today's date as YYYY-MM-DD, for file names. */
export function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}
