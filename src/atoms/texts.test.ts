import { describe, expect, it } from 'vitest';
import { pageLang, speechLocale } from './texts';

describe('the language of the page', () => {
  it('is the first one of the browser that it speaks', () => {
    expect(pageLang(['ja', 'es-AR', 'en'])).toBe('es');
    expect(pageLang(['ja', 'en-US'])).toBe('en');
    expect(pageLang(['ja'])).toBe('en');
    expect(pageLang([])).toBe('en');
  });

  it('is heard with the accent of the browser, if it has one', () => {
    expect(speechLocale('es', ['ja', 'es-AR'])).toBe('es-AR');
    expect(speechLocale('es', ['es-419'])).toBe('es-ES');
    expect(speechLocale('en', ['es-AR'])).toBe('en-US');
  });
});
