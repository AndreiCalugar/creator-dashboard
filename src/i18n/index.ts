// Interface language. English is the source: every string in the code is written in English and
// passed through t(). Romanian is a dictionary keyed by that English string, so a missing entry
// simply shows the English text. Add a language by adding a folder of dictionaries like ./ro.
import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ro';

const KEY = 'creator-dashboard:lang';
const modules = import.meta.glob<{ default: Record<string, string> }>('./ro/*.ts', { eager: true });
const RO: Record<string, string> = Object.assign({}, ...Object.values(modules).map((module) => module.default));

let lang: Lang = localStorage.getItem(KEY) === 'ro' ? 'ro' : 'en';
document.documentElement.lang = lang;
const listeners = new Set<() => void>();

export const getLang = () => lang;

export function setLang(next: Lang) {
  lang = next;
  localStorage.setItem(KEY, next);
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

/** Re-renders the caller when the language changes. The app shell uses it to redraw everything. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLang,
  );
}

/**
 * Translates an interface string. Values go in as {name} placeholders:
 * t('{done} of {total} done', { done: 2, total: 4 }).
 * Never pass user data or a prompt for Claude through it: prompts stay in English, because the
 * skills recognise them by their wording.
 */
/** Romanian says "25 de postări" from 20 up, except where the last two digits are 01 to 19. */
const needsDe = (n: number) => Number.isInteger(n) && n >= 20 && (n % 100 === 0 || n % 100 >= 20);

export function t(text: string, vars?: Record<string, string | number>): string {
  const ro = lang === 'ro';
  const out = ro ? (RO[text] ?? text) : text;
  if (!vars) return out;
  // The second group is the start of a noun right after the number, where Romanian may need "de".
  return out.replace(/\{(\w+)\}( (?!(?:din|pe|sunt|pentru|sau|la|de|s|min)\b)[a-zăâîșț])?/g, (match, name: string, noun?: string) => {
    if (!(name in vars)) return match;
    const value = vars[name];
    return `${value}${ro && noun && typeof value === 'number' && needsDe(value) ? ' de' : ''}${noun ?? ''}`;
  });
}

/** The locale for dates and numbers. */
export const locale = () => (lang === 'ro' ? 'ro' : 'en');
