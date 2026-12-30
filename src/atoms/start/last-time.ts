/** What who already played chose then, so that one press is enough. */
import { chosen, remember } from '../chosen';
import { PAGE_LANGS, type PageLang } from '../texts';
import { WAYS, type Way } from './steps';

export interface LastTime {
  readonly way: Way;
  /** The language that they spoke, or the one of the page if they did not have to. */
  readonly speaks: PageLang;
}

/** `null` if they never played, or if it is not known which language to expect from them. */
export function lastTime(canHear: boolean, pageLang: PageLang): LastTime | null {
  const way = chosen('play-with', WAYS);
  if (!way) return null;
  // Before the start asked about it, the language of the page was the one that they spoke.
  const speaks = chosen('speaks', PAGE_LANGS) ?? chosen('lang', PAGE_LANGS);
  if (!speaks && canHear && way !== 'mouse') return null;
  return { way, speaks: speaks ?? pageLang };
}

/** `speaks` is `null` if they did not say it: what they said another day is still true. */
export function rememberGame(way: Way, speaks: PageLang | null): void {
  remember('play-with', way);
  if (speaks) rememberSpoken(speaks);
}

export function rememberSpoken(lang: PageLang): void {
  remember('speaks', lang);
}
