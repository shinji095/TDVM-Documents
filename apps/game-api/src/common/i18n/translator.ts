import { EN_VI } from './en-vi';
import { VI_EN } from './vi-en';

/**
 * The client says which language it wants in the `X-Lang` header ('vi' or 'en'). Game data and
 * service messages are written mostly in Vietnamese and partly in English; responses are passed
 * through `translateData` and error messages through `translateText`, which look each string up
 * in the dictionary for that language. A request without the header is answered as written.
 */
export type Lang = 'vi' | 'en';

export function requestLang(headers: Record<string, unknown> | undefined): Lang | null {
  const value = headers?.['x-lang'];
  return value === 'vi' || value === 'en' ? value : null;
}

interface Pattern {
  regex: RegExp;
  /** For each capture group, the placeholder number it fills. */
  slots: number[];
  to: string;
}

const PLACEHOLDER = /\{(\d+)\}/g;

class Dictionary {
  private readonly exact = new Map<string, string>();
  private readonly patterns: Pattern[] = [];

  constructor(entries: Record<string, string>) {
    const withLength: { pattern: Pattern; fixed: number }[] = [];
    for (const [from, to] of Object.entries(entries)) {
      if (!/\{\d+\}/.test(from)) {
        this.exact.set(from, to);
        continue;
      }
      const slots: number[] = [];
      const source = from
        .split(/(\{\d+\})/)
        .map((part) => {
          const slot = /^\{(\d+)\}$/.exec(part);
          if (!slot) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          slots.push(Number(slot[1]));
          return '(.+?)';
        })
        .join('');
      withLength.push({ pattern: { regex: new RegExp(`^${source}$`, 's'), slots, to }, fixed: from.replace(PLACEHOLDER, '').length });
    }
    // The pattern with the most fixed text wins, so "Tiền đồn vừa bị đánh, còn {0} phút" is tried
    // before "Tiền đồn {0}".
    withLength.sort((a, b) => b.fixed - a.fixed);
    this.patterns = withLength.map((entry) => entry.pattern);
  }

  translate(text: string, usePatterns: boolean, depth = 0): string {
    const hit = this.exact.get(text);
    if (hit !== undefined) return hit;
    if (!usePatterns || depth > 2) return text;
    for (const pattern of this.patterns) {
      const match = pattern.regex.exec(text);
      if (!match) continue;
      return pattern.to.replace(PLACEHOLDER, (whole, slot: string) => {
        const group = pattern.slots.indexOf(Number(slot));
        return group < 0 ? whole : this.translate(match[group + 1], true, depth + 1);
      });
    }
    return text;
  }
}

const TO = { en: new Dictionary(VI_EN), vi: new Dictionary(EN_VI) };

/** Vietnamese patterns need a Vietnamese letter; skipping plain-ASCII strings keeps big responses cheap. */
const NON_ASCII = /[^\x00-\x7f]/;

export function translateText(text: string, lang: Lang): string {
  return TO[lang].translate(text, true);
}

/** Fields that hold names people chose or identifiers, which are never translated. */
const KEEP = new Set(['id', 'code', 'type', 'email', 'username', 'token', 'accessToken', 'refreshToken', 'url', 'status', 'kind', 'role']);

function translateString(text: string, lang: Lang): string {
  // English patterns are only for error messages; data in English is matched exactly.
  return TO[lang].translate(text, lang === 'en' && NON_ASCII.test(text));
}

/** A translated copy of a response body. Only plain objects and arrays are walked. */
export function translateData<T>(value: T, lang: Lang): T {
  return walk(value, lang, undefined) as T;
}

function walk(value: unknown, lang: Lang, key: string | undefined): unknown {
  if (typeof value === 'string') {
    return key !== undefined && (KEEP.has(key) || key.endsWith('Id') || key.endsWith('Code')) ? value : translateString(value, lang);
  }
  if (Array.isArray(value)) return value.map((item) => walk(item, lang, key));
  if (value === null || typeof value !== 'object') return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const out: Record<string, unknown> = {};
  for (const [field, item] of Object.entries(value)) out[field] = walk(item, lang, field);
  return out;
}
