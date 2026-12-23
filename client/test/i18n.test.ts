import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import nl from '../src/i18n/nl.json';

const sources = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]).sort();
const PLURAL = /_(one|other)$/;

describe('translations', () => {
  const english: Record<string, string> = en;
  const dutch: Record<string, string> = nl;

  it('have the same keys in English and Dutch', () => {
    expect(Object.keys(dutch).sort()).toEqual(Object.keys(english).sort());
  });

  it('use the same placeholders in both languages', () => {
    const different = Object.keys(english).filter(key =>
      dutch[key] !== undefined && placeholders(english[key]!).join() !== placeholders(dutch[key]!).join());
    expect(different).toEqual([]);
  });

  it('have both forms of every plural', () => {
    const stems = new Set(Object.keys(english).filter(key => PLURAL.test(key)).map(key => key.replace(PLURAL, '')));
    const incomplete = [...stems].filter(stem => !(`${stem}_one` in english) || !(`${stem}_other` in english));
    expect(incomplete).toEqual([]);
  });

  it('exist for every key the pages ask for', () => {
    const missing = new Set<string>();
    for (const [file, code] of Object.entries(sources)) {
      // t('some.key') and i18n.t('some.key'); keys built at run time are not checked
      for (const match of code.matchAll(/\bt\(\s*'([\w.]+)'\s*[,)]/g)) {
        const key = match[1]!;
        if (!(key in english) && !(`${key}_other` in english)) missing.add(`${key} (${file.replace('../src/', '')})`);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
