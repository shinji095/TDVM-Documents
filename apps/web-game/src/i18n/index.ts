/**
 * The game speaks Vietnamese and English. Text is written in Vietnamese in the code and wrapped
 * in `t()`; the Vietnamese is its own key, so code stays readable and a missing translation
 * falls back to it rather than to a bare key.
 *
 *   t('Đổi tên')                      -> 'Rename'
 *   t('Giáo sĩ ({0}/{1})', 2, 3)      -> 'Missionaries (2/3)'
 *
 * The language is read once at start-up. Changing it reloads the page, because most of the
 * interface is built once rather than re-rendered.
 *
 * The server translates the game's own data (item, skill, building names...) and its error
 * messages from the `X-Lang` header the API client sends; see apps/game-api/src/i18n.
 */
import { EN } from './en';
import { placeNameEn } from './places';

export type Lang = 'vi' | 'en';

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
];

const STORAGE_KEY = 'civ.lang';

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch {
    // Storage can be blocked; fall through to the default.
  }
  return 'vi';
}

let current: Lang = initialLang();
document.documentElement.lang = current;

export function getLang(): Lang {
  return current;
}

/** For Intl number and date formatting. */
export function locale(): string {
  return current === 'en' ? 'en-US' : 'vi-VN';
}

export function setLang(lang: Lang) {
  if (lang === current) return;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Without storage the choice lasts until the reload below, which is all we can do.
  }
  current = lang;
  window.location.reload();
}

/** Translate `text` (Vietnamese) and fill `{0}`, `{1}`... with `args`. */
export function t(text: string, ...args: unknown[]): string {
  const template = current === 'en' ? EN[text] ?? text : text;
  if (!args.length) return template;
  return template.replace(/\{(\d+)\}/g, (match, index) => (Number(index) < args.length ? String(args[Number(index)]) : match));
}

/** A place on the world map, e.g. 'Bắc Đông Mạc Bắc' -> 'Northeast Mobei'. */
export function placeName(name: string): string {
  return current === 'en' ? placeNameEn(name) : name;
}
