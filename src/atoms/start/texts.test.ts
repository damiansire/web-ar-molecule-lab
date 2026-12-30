import { describe, expect, it } from 'vitest';
import { PAGE_LANGS } from '../texts';
import { startTexts } from './texts';

/** Everything that can be read before the game, in one line each. */
function allOf(texts: unknown): string[] {
  if (typeof texts === 'string') return [texts];
  return typeof texts === 'object' && texts !== null ? Object.values(texts).flatMap(allOf) : [];
}

describe.each(PAGE_LANGS)('what is read before the game, in %s', (lang) => {
  it('from the first screen it says how an atom appears, also for who does not speak', () => {
    const word = { es: 'oxígeno', en: 'oxygen' }[lang];
    const withVoice = startTexts(lang, { isTouch: false, canHear: true });
    expect(withVoice.lead).toMatch(new RegExp(`^(Decí|Say) .${word}.`));
    expect(withVoice.lead).toMatch(/tocalo en la tabla|press it in the table/);
    expect(startTexts(lang, { isTouch: false, canHear: false }).lead).toMatch(/^(Tocá|Press) /);
  });

  it('nobody is told to speak in a browser that does not understand speech', () => {
    const { lead, lesson, uses } = startTexts(lang, { isTouch: false, canHear: false });
    for (const text of allOf([lead, lesson, uses])) expect(text).not.toMatch(/\b(dec[ií]|say)|micrófono y|and microphone/i);
    expect(allOf(lesson).filter((text) => /tabla|table/.test(text))).toHaveLength(2);
  });

  it('a phone is not a computer, and has no mouse', () => {
    const touch = allOf(startTexts(lang, { isTouch: true, canHear: true })).join('\n');
    expect(touch).not.toMatch(/computadora|computer|mouse/i);
    expect(touch).toMatch(/este aparato|this device/);
    expect(allOf(startTexts(lang, { isTouch: false, canHear: true })).join('\n')).toMatch(/computadora|computer/);
  });
});
