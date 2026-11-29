/**
 * Theme handling: Dark, Medium (dim), Light.
 * Persisted in localStorage and applied as data-theme on <html>.
 */

export const THEMES = ['dark', 'medium', 'light'];

export const THEME_ICONS = {
  dark: '☾',
  medium: '◐',
  light: '☀',
};

let current = 'dark';

export function getTheme() {
  return current;
}

export function setTheme(name, { persist = true } = {}) {
  current = THEMES.includes(name) ? name : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = current;
  }
  if (persist) {
    try {
      window.localStorage.setItem('og.theme', current);
    } catch {
      /* private mode */
    }
  }
  updateToggle();
  return current;
}

export function cycleTheme() {
  const index = THEMES.indexOf(current);
  return setTheme(THEMES[(index + 1) % THEMES.length]);
}

export function initTheme() {
  let stored = null;
  try {
    stored = window.localStorage.getItem('og.theme');
  } catch {
    stored = null;
  }
  setTheme(THEMES.includes(stored) ? stored : 'dark', { persist: false });
}

function updateToggle() {
  if (typeof document === 'undefined') return;
  const button = document.querySelector('#theme-toggle');
  if (!button) return;
  button.textContent = THEME_ICONS[current];
  button.title = `Theme: ${current[0].toUpperCase()}${current.slice(1)}`;
  button.setAttribute('aria-label', `Theme: ${current}. Click to switch.`);
}
