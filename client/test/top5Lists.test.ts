import type { BookResponse, MeetResponse } from '@readingcircle/shared';
import { describe, expect, it } from 'vitest';
import { findBook, findMeet, parseTop5Lists, rankedMeets } from '../src/lib/top5Lists';

const list = (member: string, meet: string, ...titles: string[]) => ({ member, meet, titles: titles.map((title, i) => ({ rank: i + 1, title })) });
const read = (text: string) => parseTop5Lists(text).map(({ member, meet, titles }) => ({ member, meet, titles }));

describe('reading old Top 5 lists', () => {
  it('takes a line per member', () => {
    expect(read('Datum;Lid;1;2;3\n12-3-2019;Sanne;Stoner;Emma;\n;Bram;Emma;;')).toEqual([list('Sanne', '12-3-2019', 'Stoner', 'Emma'), list('Bram', '', 'Emma')]);
    expect(read('Naam\tPlaats 1\tPlaats 2\tBijeenkomst\nSanne\tStoner\tEmma\tPachinko')).toEqual([list('Sanne', 'Pachinko', 'Stoner', 'Emma')]);
  });

  it('takes a column per member', () => {
    expect(read('\tSanne\tBram\n1\tStoner\tEmma\n2\tEmma\tStoner')).toEqual([list('Sanne', '', 'Stoner', 'Emma'), list('Bram', '', 'Emma', 'Stoner')]);
  });

  it('takes a line per book, in any order', () => {
    expect(read('datum,lid,plaats,boek\n2019,Sanne,2,Emma\n2019,Sanne,1,Stoner\n2020,Sanne,1,Emma')).toEqual([list('Sanne', '2019', 'Stoner', 'Emma'), list('Sanne', '2020', 'Emma')]);
  });

  it('takes lines without column names', () => {
    expect(read('Sanne;Stoner;Emma\n3 mei 2020;Bram;Emma')).toEqual([list('Sanne', '', 'Stoner', 'Emma'), list('Bram', '3 mei 2020', 'Emma')]);
  });

  it('keeps the place when one is skipped', () => {
    expect(parseTop5Lists('lid;1;2;3\nSanne;Stoner;;Emma')[0]!.titles).toEqual([{ rank: 1, title: 'Stoner' }, { rank: 3, title: 'Emma' }]);
  });
});

const book = (id: string, title: string, author: string) => ({ id, title, author }) as BookResponse;
const books = [book('1', 'The Vegetarian', 'Han Kang'), book('2', 'Stoner', 'John Williams'), book('3', 'Home', 'Toni Morrison'), book('4', 'Home', 'Marilynne Robinson'), book('5', 'De avonden', 'Gerard Reve')];

describe('finding what is meant', () => {
  it('sees through how a title is written down', () => {
    expect(findBook('vegetarian', books)?.id).toBe('1');
    expect(findBook('Avonden!', books)?.id).toBe('5');
    expect(findBook('Stoner (John Williams)', books)?.id).toBe('2');
    expect(findBook('Robinson - Home', books)?.id).toBe('4');
  });

  it('does not guess', () => {
    expect(findBook('Home', books)).toBeUndefined();
    expect(findBook('Stoner and friends', books)).toBeUndefined();
  });

  it('finds the meet by day, year or book', () => {
    const meet = (id: string, selectedDate: string | null, selectedBookTitle: string, phase = 'completed') => ({ id, selectedDate, selectedBookTitle, phase, createdAt: selectedDate ?? '2000-01-01T00:00:00.000Z' }) as MeetResponse;
    const meets = rankedMeets([meet('old', null, 'Emma'), meet('a', '2019-03-12T19:00:00.000Z', 'Stoner'), meet('b', '2019-09-01T19:00:00.000Z', '1984'), meet('draft', null, 'Emma', 'draft')]);
    expect(meets.map(m => m.id)).toEqual(['b', 'a', 'old']);
    expect(findMeet('12 maart 2019', meets)?.id).toBe('a');
    expect(findMeet('2019', meets)?.id).toBe('b');
    expect(findMeet('1984', meets)?.id).toBe('b');
    expect(findMeet('emma', meets)?.id).toBe('old');
    expect(findMeet('2021', meets)).toBeUndefined();
  });
});
