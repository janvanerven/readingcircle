import { parseCsvRows, type BookResponse, type MeetResponse } from '@readingcircle/shared';
import { readDate } from './pastMeets';

/** One member's Top 5, as read from someone's old list. */
export interface Top5Line {
  /** Position among the lists, from 1. */
  row: number;
  member: string;
  /** What says which meet it belongs to: a date, a year, or the book of that meet. Empty if nothing does. */
  meet: string;
  titles: { rank: number; title: string }[];
}

type Column = 'member' | 'date' | 'book' | 'rank';

/** The names people give their columns, in English and Dutch. */
const COLUMN_NAMES: Record<Column, string[]> = {
  member: ['member', 'name', 'who', 'person', 'lid', 'naam', 'wie', 'persoon', 'host'],
  date: ['date', 'when', 'year', 'datum', 'wanneer', 'jaar'],
  book: ['meet', 'book', 'title', 'bijeenkomst', 'boek', 'titel'],
  rank: ['rank', 'place', 'position', 'nr', 'nr.', '#', 'number', 'rang', 'plaats', 'plek', 'positie', 'nummer'],
};

const key = (text: string) => text.trim().toLowerCase();

const RANK = /^(?:#|nr\.?|no\.?|number|nummer|top|place|rank|plaats|plek|book|boek)? ?([1-5])(?:\.|e|ste|de|st|nd|rd|th)?$/;
const rankOf = (text: string) => Number(RANK.exec(key(text))?.[1] ?? 0);

const isYear = (text: string) => /^(19|20)\d{2}$/.test(text);

/**
 * Reads Top 5 lists from a CSV file or cells copied from a spreadsheet, in the ways people keep them:
 * - a line per member, with the places 1 to 5 as columns;
 * - a column per member, with the places 1 to 5 as lines;
 * - a line per book, with the member and the place;
 * - without column names: (date,) member, then the books from 1 to 5.
 */
export function parseTop5Lists(input: string): Top5Line[] {
  const rows = parseCsvRows(input.replace(/^\s*\n/, ''));
  const [header, ...data] = rows;
  if (!header) return [];
  const columnAt = (column: Column) => header.findIndex(cell => COLUMN_NAMES[column].includes(key(cell)));
  const [member, date, book, rank] = [columnAt('member'), columnAt('date'), columnAt('book'), columnAt('rank')];
  const meetOf = (cells: string[]) => cells[date] || cells[book] || '';
  const lists: Omit<Top5Line, 'row'>[] = [];

  const places = header.map((cell, index) => ({ index, rank: rankOf(cell) })).filter(c => c.rank);
  if (places.length >= 2) {
    const name = member >= 0 ? member : header.findIndex((cell, i) => i !== date && i !== book && !rankOf(cell));
    for (const cells of data) {
      lists.push({ member: cells[name] ?? '', meet: meetOf(cells), titles: places.map(p => ({ rank: p.rank, title: cells[p.index] ?? '' })) });
    }
  } else if (member >= 0 && rank >= 0 && book >= 0) {
    const grouped = new Map<string, Omit<Top5Line, 'row'>>();
    for (const cells of data) {
      const id = `${key(cells[member] ?? '')}|${key(cells[date] ?? '')}`;
      const list = grouped.get(id) ?? { member: cells[member] ?? '', meet: cells[date] ?? '', titles: [] };
      list.titles.push({ rank: rankOf(cells[rank] ?? ''), title: cells[book] ?? '' });
      grouped.set(id, list);
    }
    lists.push(...grouped.values());
  } else if (data.length > 0 && data.every(cells => rankOf(cells[0] ?? ''))) {
    header.slice(1).forEach((name, i) => {
      lists.push({ member: name, meet: '', titles: data.map(cells => ({ rank: rankOf(cells[0]!), title: cells[i + 1] ?? '' })) });
    });
  } else {
    for (const cells of member >= 0 ? data : rows) {
      const dated = !!readDate(cells[0]!) || isYear(cells[0]!);
      const [name, ...titles] = dated ? cells.slice(1) : cells;
      lists.push({ member: name ?? '', meet: dated ? cells[0]! : '', titles: titles.slice(0, 5).map((title, i) => ({ rank: i + 1, title })) });
    }
  }

  return lists
    .map(list => ({ ...list, titles: list.titles.filter(t => t.title).sort((a, b) => a.rank - b.rank) }))
    .filter(list => list.titles.length > 0)
    .map((list, i) => ({ row: i + 1, ...list }));
}

/** The same for "The Vegetarian", "vegetarian" and "Végétarian!": how people write titles down. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|an?|de|het|een|t) (?=.)/, '');

/** Finds the one book a title stands for, also when the author is written before or after it. */
export function findBook(text: string, books: BookResponse[]): BookResponse | undefined {
  const wanted = plain(text);
  const only = (found: BookResponse[]) => (found.length === 1 ? found[0] : undefined);
  const words = new Set(wanted.split(' '));
  return only(books.filter(b => plain(b.title) === wanted)) ?? only(books.filter(b => {
    const title = plain(b.title);
    const surname = plain(b.author).split(' ').pop()!;
    return !!title && (wanted.startsWith(`${title} `) || wanted.endsWith(` ${title}`)) && words.has(surname);
  }));
}

const dayOf = (iso: string) => new Date(iso).toDateString();

/** The moment a meet counts from: its date, or else its place in the order. */
const momentOf = (meet: MeetResponse) => meet.selectedDate ?? meet.createdAt;

/** Meets a Top 5 can belong to, the latest first. */
export const rankedMeets = (meets: MeetResponse[]) => meets
  .filter(m => m.phase === 'completed' || m.phase === 'reading')
  .sort((a, b) => momentOf(b).localeCompare(momentOf(a)));

/** Finds the meet a date, a year (its last meet) or a book title stands for. `meets` has the latest first. */
export function findMeet(text: string, meets: MeetResponse[]): MeetResponse | undefined {
  const inYear = isYear(text) && meets.find(m => m.selectedDate && new Date(m.selectedDate).getFullYear() === Number(text));
  if (inYear) return inYear;
  const date = readDate(text);
  const found = meets.filter(m => (date
    ? m.selectedDate && dayOf(m.selectedDate) === dayOf(date)
    : m.selectedBookTitle && plain(m.selectedBookTitle) === plain(text)));
  return found.length === 1 ? found[0] : undefined;
}
