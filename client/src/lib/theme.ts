/**
 * Colour mode and density, remembered on this device. The attributes on <html> select the design
 * tokens; public/theme-init.js sets them before the first paint with the same rules.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
export type Density = 'compact' | 'roomy';

const THEME_KEY = 'theme';
const DENSITY_KEY = 'density';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed
  }
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemeChoice(): ThemeChoice {
  const value = stored(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Without a stored choice, touch devices get the roomy controls. */
export function getDensity(): Density {
  const value = stored(DENSITY_KEY);
  if (value === 'compact' || value === 'roomy') return value;
  return window.matchMedia('(pointer: coarse)').matches ? 'roomy' : 'compact';
}

function applyMode(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && darkQuery().matches);
  document.documentElement.setAttribute('data-mode', dark ? 'dark' : 'light');
}

export function setThemeChoice(choice: ThemeChoice) {
  store(THEME_KEY, choice === 'system' ? null : choice);
  applyMode(choice);
}

export function setDensity(density: Density) {
  store(DENSITY_KEY, density);
  document.documentElement.setAttribute('data-density', density);
}

/** Keeps "follow the system" in step while the app is open. Call once at startup. */
export function watchSystemTheme() {
  darkQuery().addEventListener('change', () => applyMode(getThemeChoice()));
}
