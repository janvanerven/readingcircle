import { render } from '@testing-library/react';
import { BookOpen } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from '../src/components/ui';
import { seasonOf } from '../src/lib/season';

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
