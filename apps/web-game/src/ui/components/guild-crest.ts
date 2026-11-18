import { el } from '../dom';

export function guildInitial(name: string) {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '';
}

/** A stable hue per guild name, so a guild keeps the same flag colours everywhere. */
export function guildHue(name: string): number {
  let hash = 0;
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}

/**
 * A guild's pennant: colours come from its name and the initial from its first letter, since
 * guilds don't store a custom emblem. Decorative; the guild's name is always written beside it.
 */
export function guildFlag(name: string, size: 'small' | 'medium' = 'small'): HTMLElement {
  const flag = el('span', { className: `guild-flag ${size}`, text: guildInitial(name), attrs: { 'aria-hidden': 'true' } });
  flag.style.setProperty('--flag-hue', String(guildHue(name)));
  return flag;
}
