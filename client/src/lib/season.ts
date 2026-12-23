export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Place = 'terrace' | 'quay' | 'market' | 'park' | 'polder' | 'library';
export type DayPart = 'morning' | 'afternoon' | 'evening';

const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

/** The places of the design system's scenery, in the order in which the home page visits them. */
export const PLACES: readonly Place[] = ['terrace', 'park', 'quay', 'library', 'market', 'polder'];

/** The meteorological season of a date in the northern hemisphere: spring starts on 1 March. */
export function seasonOf(date: Date): Season {
  return SEASONS[Math.floor(((date.getMonth() + 10) % 12) / 3)]!;
}

/** The place of the day: the next one each day, the same for everyone, back at the first after six days. */
export function placeOf(date: Date): Place {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return PLACES[day % PLACES.length]!;
}

/** Morning from five o'clock, afternoon from noon, evening from six until five in the morning. */
export function dayPartOf(date: Date): DayPart {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  return hour >= 12 && hour < 18 ? 'afternoon' : 'evening';
}

/** What the home page shows at a moment: where, in which season, and how to greet. */
export function sceneOf(date: Date): { place: Place; season: Season; dayPart: DayPart } {
  return { place: placeOf(date), season: seasonOf(date), dayPart: dayPartOf(date) };
}
