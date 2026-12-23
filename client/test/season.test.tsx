import { render } from '@testing-library/react';
import { BookOpen } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState, HostScene, SignInScene } from '../src/components/ui';
import en from '../src/i18n/en.json';
import nl from '../src/i18n/nl.json';
import { PLACES, dayPartOf, placeOf, sceneOf, seasonOf } from '../src/lib/season';

describe('the season', () => {
  it('turns on the first of March, June, September and December', () => {
    const on = (month: number, day: number) => seasonOf(new Date(2026, month - 1, day));
    expect([on(2, 28), on(3, 1), on(5, 31), on(6, 1), on(8, 31), on(9, 1), on(11, 30), on(12, 1), on(1, 1)])
      .toEqual(['winter', 'spring', 'spring', 'summer', 'summer', 'autumn', 'autumn', 'winter', 'winter']);
  });
});

describe('an empty list', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a place in town in the season of the day', () => {
    vi.useFakeTimers({ now: new Date(2026, 6, 14) });
    const { container } = render(<EmptyState icon={BookOpen} scene="terrace">No books yet</EmptyState>);
    const scene = container.querySelector('.ct-scene')!;
    expect(scene.getAttribute('data-location')).toBe('terrace');
    expect(scene.getAttribute('data-season')).toBe('summer');
    expect(scene.textContent).toBe('No books yet');
    // The artwork says nothing a screen reader needs
    expect(scene.querySelector('.ct-scene__art')!.getAttribute('aria-hidden')).toBe('true');
    expect(scene.querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('stays plain without a scene', () => {
    const { container } = render(<EmptyState icon={BookOpen}>No books match</EmptyState>);
    expect(container.querySelector('.ct-scene')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('the hosts', () => {
  afterEach(() => vi.useRealTimers());

  it('Agnes stands in the place and season the page chose, next to the welcome', () => {
    const { container } = render(<HostScene place="polder" season="autumn"><h1>Good evening, Mila</h1></HostScene>);
    const scene = container.querySelector('.ct-scene')!;
    expect(scene.getAttribute('data-location')).toBe('polder');
    expect(scene.getAttribute('data-season')).toBe('autumn');
    expect(scene.textContent).toBe('Good evening, Mila');
    expect(scene.querySelector('.ct-scene__art')!.getAttribute('aria-hidden')).toBe('true');
    expect(scene.querySelector('img')!.getAttribute('src')).toContain('agnes');
  });

  it('Hugo stands on the quay of the season at the door', () => {
    vi.useFakeTimers({ now: new Date(2026, 3, 20) });
    const { container } = render(<SignInScene corner={<button>Nederlands</button>}><form /></SignInScene>);
    const scene = container.querySelector('.ct-scene')!;
    expect(scene.getAttribute('data-location')).toBe('quay');
    expect(scene.getAttribute('data-season')).toBe('spring');
    expect(scene.querySelector('.ct-scene__art')!.getAttribute('aria-hidden')).toBe('true');
    expect(scene.querySelector('img')!.getAttribute('src')).toContain('hugo');
    expect(scene.querySelector('form')).not.toBeNull();
    expect(scene.textContent).toBe('Nederlands');
  });
});

describe('the home page from day to day', () => {
  it('visits a new place each day and every place in six days', () => {
    const week = Array.from({ length: 7 }, (_, day) => placeOf(new Date(2026, 11, 28 + day)));   // across New Year
    expect(new Set(week.slice(0, 6))).toEqual(new Set(PLACES));
    expect(week[6]).toBe(week[0]);
    week.slice(1).forEach((place, index) => expect(place).not.toBe(week[index]));
  });

  it('is the same place all day', () => {
    expect(placeOf(new Date(2026, 4, 9, 0, 5))).toBe(placeOf(new Date(2026, 4, 9, 23, 55)));
  });

  it('greets by the time of day', () => {
    const at = (hour: number) => dayPartOf(new Date(2026, 4, 9, hour, 30));
    expect([4, 5, 11, 12, 17, 18, 23, 0].map(at))
      .toEqual(['evening', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'evening']);
  });

  it('has a greeting for every time of day and a line for every place in every season, in both languages', () => {
    const missing: string[] = [];
    for (const [language, texts] of Object.entries<Record<string, string>>({ en, nl })) {
      for (const part of ['morning', 'afternoon', 'evening']) {
        if (!texts[`dashboard.greeting.${part}`]) missing.push(`${language} greeting ${part}`);
      }
      for (const place of PLACES) {
        for (const season of ['spring', 'summer', 'autumn', 'winter']) {
          if (!texts[`dashboard.place.${place}.${season}`]) missing.push(`${language} ${place} ${season}`);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(Object.keys(en).filter(key => key.startsWith('dashboard.place.'))).toHaveLength(PLACES.length * 4);
  });

  it('puts place, season and greeting together for a moment', () => {
    expect(sceneOf(new Date(2026, 6, 14, 9))).toEqual({ place: placeOf(new Date(2026, 6, 14)), season: 'summer', dayPart: 'morning' });
  });
});
