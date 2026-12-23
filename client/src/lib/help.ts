/** One tutorial on the help page: the page it explains and how many steps it has. */
export interface HelpSection {
  id: string;
  /** Where "Open this page" leads. Pages about one book or one meet have no address of their own. */
  to?: string;
  steps: number;
  adminOnly?: boolean;
}

// The texts are help.<id>.title, help.<id>.intro and help.<id>.step1 … stepN in the translation files
export const HELP_SECTIONS: readonly HelpSection[] = [
  { id: 'home', to: '/', steps: 3 },
  { id: 'books', to: '/books', steps: 4 },
  { id: 'book', steps: 4 },
  { id: 'meets', to: '/meets', steps: 3 },
  { id: 'meet', steps: 5 },
  { id: 'members', to: '/members', steps: 2 },
  { id: 'stats', to: '/stats', steps: 2 },
  { id: 'settings', to: '/settings', steps: 3 },
  { id: 'admin', to: '/admin', steps: 4, adminOnly: true },
];

/** The tutorial that belongs to an address in the app, if there is one. */
export function helpSectionFor(pathname: string): string | undefined {
  if (pathname === '/') return 'home';
  const [, first, second] = pathname.split('/');
  switch (first) {
    case 'books': return second ? 'book' : 'books';
    case 'meets': return second ? 'meet' : 'meets';
    case 'members': return 'members';
    case 'stats': return 'stats';
    case 'settings': return 'settings';
    case 'admin': return 'admin';
    default: return undefined;
  }
}
