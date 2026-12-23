export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

/** The meteorological season of a date in the northern hemisphere: spring starts on 1 March. */
export function seasonOf(date: Date): Season {
  return SEASONS[Math.floor(((date.getMonth() + 10) % 12) / 3)]!;
}
