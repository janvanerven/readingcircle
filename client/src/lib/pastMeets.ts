import { parseCsv } from '@readingcircle/shared';
import { toLocalDateTimeInput } from './utils';

/** One line of someone's list of past meets, as read. */
export interface PastMeetLine {
  /** Position in the list, from 1. */
  row: number;
  sequence: string;
  host: string;
  book: string;
  author: string;
  /** What the list says, and the same as a value for a date field: empty when it could not be read. */
  dateText: string;
  date: string;
  location: string;
}

type Column = 'sequence' | 'host' | 'book' | 'author' | 'date' | 'location';

/** The names people give their columns, in English and Dutch. */
const COLUMN_NAMES: Record<Column, string[]> = {
  sequence: ['sequence', 'nr', 'nr.', 'no', '#', 'number', 'nummer', 'volgnummer'],
  host: ['host', 'hosted by', 'at', 'gastheer', 'gastvrouw', 'bij', 'organisator', 'wie', 'who', 'member', 'lid'],
  book: ['book', 'title', 'book title', 'boek', 'titel', 'boektitel'],
  author: ['author', 'writer', 'auteur', 'schrijver'],
  date: ['date', 'datum', 'when', 'wanneer', 'day', 'dag'],
  location: ['location', 'place', 'where', 'locatie', 'plaats', 'waar'],
};

/** The order assumed when a list has no line with column names. */
export const DEFAULT_ORDER: Column[] = ['date', 'host', 'book', 'author', 'location'];

const columnOf = (name: string) => (Object.keys(COLUMN_NAMES) as Column[]).find(c => COLUMN_NAMES[c].includes(name.trim().toLowerCase()));

/** Reads a list of past meets: a CSV file, or cells copied from a spreadsheet. */
export function parsePastMeets(input: string): PastMeetLine[] {
  const text = input.replace(/^\uFEFF/, '').replace(/^\s*\n/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = ['\t', ';', ','].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best));
  const named = firstLine.split(delimiter).filter(cell => columnOf(cell.replace(/"/g, '')));
  const table = named.length >= 2 ? text : `${DEFAULT_ORDER.join(delimiter)}\n${text}`;

  return parseCsv(table).map((record, index) => {
    const line: PastMeetLine = { row: index + 1, sequence: '', host: '', book: '', author: '', dateText: '', date: '', location: '' };
    for (const [name, value] of Object.entries(record)) {
      const column = columnOf(name);
      if (!column) continue;
      if (column === 'date') line.dateText = value.trim();
      else line[column] = value.trim();
    }
    line.date = readDate(line.dateText);
    return line;
  });
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DUTCH_MONTHS: Record<string, string> = { mrt: 'mar', maa: 'mar', mei: 'may', okt: 'oct' };

/** What time a meet is taken to start when the list gives only a day. */
const DEFAULT_HOUR = 19;

/**
 * Reads 2019-03-12, 12-3-2019, 12/3/2019 and 12 March 2019 (or maart), with or without a time, as a
 * value for a date field. The day comes before the month. Anything else gives an empty string, so
 * that a person decides.
 */
export function readDate(text: string): string {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2})[:.](\d{2}))?/.exec(text);
  const numbers = /^(?:[a-z]+\.?,? )?(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})(?:,? +(\d{1,2})[:.](\d{2}))?/i.exec(text);
  const words = /^(?:[a-z]+\.?,? )?(\d{1,2})[- ]([a-z]{3,})\.?[-, ]+(\d{4})(?:,? +(\d{1,2})[:.](\d{2}))?/i.exec(text);
  let parts: (string | undefined)[] | undefined;
  if (iso) parts = iso.slice(1);
  else if (numbers) parts = [numbers[3], numbers[2], numbers[1], numbers[4], numbers[5]];
  else if (words) {
    const short = words[2]!.slice(0, 3).toLowerCase();
    parts = [words[3], String(MONTHS.indexOf(DUTCH_MONTHS[short] ?? short) + 1), words[1], words[4], words[5]];
  }
  if (!parts) return '';
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day, parts[3] ? Number(parts[3]) : DEFAULT_HOUR, Number(parts[4] ?? 0));
  // 31-2-2019 would quietly become 3 March
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? toLocalDateTimeInput(date) : '';
}
