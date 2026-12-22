import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv';

describe('parseCsv', () => {
  it('keys rows by lower-cased header', () => {
    expect(parseCsv('Title,Author\nDune,Frank Herbert')).toEqual([{ title: 'Dune', author: 'Frank Herbert' }]);
  });

  it('keeps delimiters and line breaks inside quoted fields', () => {
    expect(parseCsv('title,introduction\r\n"Emma","Line one,\r\nline two"\r\nDune,x')).toEqual([
      { title: 'Emma', introduction: 'Line one,\r\nline two' },
      { title: 'Dune', introduction: 'x' },
    ]);
  });

  it('unescapes doubled quotes', () => {
    expect(parseCsv('title\n"The ""Great"" Gatsby"')).toEqual([{ title: 'The "Great" Gatsby' }]);
  });

  it('detects a semicolon delimiter from the header line', () => {
    expect(parseCsv('title;author\nHello, World;Ann')).toEqual([{ title: 'Hello, World', author: 'Ann' }]);
  });

  it('ignores delimiters inside quoted header names when detecting', () => {
    expect(parseCsv('"a;b;c",title\n1,2')).toEqual([{ 'a;b;c': '1', title: '2' }]);
  });

  it('strips a byte order mark', () => {
    expect(parseCsv('\uFEFFtitle\nDune')).toEqual([{ title: 'Dune' }]);
  });

  it('skips blank lines and fills missing cells', () => {
    expect(parseCsv('title,author\n\nDune\n , \n\n')).toEqual([{ title: 'Dune', author: '' }]);
  });

  it('returns nothing for empty or header-only input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('title,author\n')).toEqual([]);
  });
});
