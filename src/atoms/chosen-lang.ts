/** The language that the person chose, for the next time. */
import { PAGE_LANGS, type PageLang } from './texts';

const KEY = 'atoms:lang';

export function chosenLang(): PageLang | null {
  try {
    const saved = localStorage.getItem(KEY);
    return PAGE_LANGS.find((lang) => lang === saved) ?? null;
  } catch {
    // Without storage, in a private window for instance, it is asked every time.
    return null;
  }
}

export function rememberLang(lang: PageLang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch (err) {
    console.warn('The language will not be remembered:', err);
  }
}
