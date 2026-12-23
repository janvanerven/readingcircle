/* global document, localStorage, window */
// Sets the colour mode and density on <html> before the first paint, so a reload never flashes the
// wrong theme. It is a file of its own because the server's Content-Security-Policy refuses inline
// scripts. Keep the rules in step with src/lib/theme.ts, which applies later changes.
(function () {
  var theme = null;
  var density = null;
  try {
    theme = localStorage.getItem('theme');
    density = localStorage.getItem('density');
  } catch {
    // Storage can be blocked; the system preference still applies
  }
  var dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var roomy = density === 'roomy' || (density !== 'compact' && window.matchMedia('(pointer: coarse)').matches);
  var root = document.documentElement;
  root.setAttribute('data-mode', dark ? 'dark' : 'light');
  root.setAttribute('data-density', roomy ? 'roomy' : 'compact');
})();
