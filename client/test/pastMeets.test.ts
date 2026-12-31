import { describe, expect, it } from 'vitest';
import { parsePastMeets, readDate } from '../src/lib/pastMeets';

describe('reading a list of past meets', () => {
  it('takes cells pasted from a spreadsheet, in any order, with Dutch column names', () => {
    expect(parsePastMeets('Titel\tAuteur\tBij\tDatum\nEmma\tJane Austen\tMila\t12-3-2019\n')).toEqual([
      { row: 1, sequence: '', host: 'Mila', book: 'Emma', author: 'Jane Austen', dateText: '12-3-2019', date: '2019-03-12T19:00', location: '' },
    ]);
  });

  it('takes a list without column names in the default order', () => {
    expect(parsePastMeets('2019-03-12;Mila;Emma;Jane Austen;Online\n;Bram;Dune')).toMatchObject([
      { host: 'Mila', book: 'Emma', author: 'Jane Austen', location: 'Online' },
      { row: 2, host: 'Bram', book: 'Dune', date: '' },
    ]);
  });

  it('still takes the template from earlier versions', () => {
    expect(parsePastMeets('sequence,host,book\n1,Mila,"Emma, a novel"')).toMatchObject([{ sequence: '1', host: 'Mila', book: 'Emma, a novel' }]);
  });
});

describe('reading a date', () => {
  it.each([
    ['2019-03-12', '2019-03-12T19:00'],
    ['2019-03-12 20:30', '2019-03-12T20:30'],
    ['12/3/2019', '2019-03-12T19:00'],
    ['12.03.2019 20.15', '2019-03-12T20:15'],
    ['12 maart 2019', '2019-03-12T19:00'],
    ['di 12 mrt 2019', '2019-03-12T19:00'],
    ['1 May 2020', '2020-05-01T19:00'],
    ['12 oktober 2020', '2020-10-12T19:00'],
    ['31-2-2019', ''],
    ['maart 2019', ''],
    ['12-3-19', ''],
    ['', ''],
  ])('%s', (text, expected) => expect(readDate(text)).toBe(expected));
});
