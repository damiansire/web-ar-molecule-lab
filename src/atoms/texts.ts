/**
 * What a person reads on this page while they play: what comes before has its own, in `start/texts.ts`.
 * The names of atoms and molecules come from `chemistry.ts`.
 */
import { resolveLang } from '../voice';
import type { Hearing } from './listener';

export const PAGE_LANGS = ['es', 'en'] as const;
export type PageLang = (typeof PAGE_LANGS)[number];
export const LANG_NAMES: Readonly<Record<PageLang, string>> = { es: 'Español', en: 'English' };

export interface PageTexts {
  readonly title: string;
  readonly reset: string;
  readonly table: string;
  readonly cameraLost: string;
  readonly detectorLost: string;
  readonly hearing: Readonly<Record<Exclude<Hearing, 'off'>, string>>;
  readonly hints: Readonly<Record<
    | 'showHand' | 'say' | 'sayAnother' | 'press' | 'pressAnother' | 'tilt' | 'gas' | 'notYet' | 'cannotHear'
    | 'notUnderstood',
    string
  >>;
  /** What is said in another way to who plays with the head. */
  readonly headHints: Partial<PageTexts['hints']>;
}

export const TEXTS: Readonly<Record<PageLang, PageTexts>> = {
  es: {
    title: 'Laboratorio de moléculas',
    reset: 'Empezar de nuevo',
    table: 'Tabla periódica',
    cameraLost: 'Se cortó la cámara. Recargá la página para volver a usarla, o seguí con el mouse.',
    detectorLost: 'Dejé de verte. Recargá la página para volver a empezar, o seguí con el mouse.',
    hearing: {
      listening: 'Te escucho en español',
      noMicrophone: 'No tengo micrófono. Tocá los átomos en la tabla.',
      unavailable: 'Este navegador no me pasa tu voz. Abrí la página en Chrome, o tocá los átomos en la tabla.',
      noService: 'No llego al servicio que entiende tu voz. Fijate la conexión o probá en Chrome. Mientras, tocá los átomos en la tabla.',
    },
    hints: {
      showHand: 'Estirá la mano frente a la cámara',
      say: 'Decí «oxígeno»',
      sayAnother: 'Decí otro átomo y se engancha',
      press: 'Tocá un átomo de la tabla',
      pressAnother: 'Tocá otro átomo y se engancha',
      tilt: 'Incliná la mano y se vuelca',
      gas: 'Acercalo a la vela',
      notYet: 'Por ahora hay hidrógeno, oxígeno y carbono',
      cannotHear: 'No te escucho. Fijate el micrófono, o tocá los átomos en la tabla',
      // Whoever needs the second half does not speak this language.
      notUnderstood: 'No reconozco ningún átomo. Do you speak English? Press EN',
    },
    headHints: {
      showHand: 'Ponete frente a la cámara',
      gas: 'Agachate y acercalo a la vela',
    },
  },
  en: {
    title: 'Molecule Lab',
    reset: 'Start over',
    table: 'Periodic table',
    cameraLost: 'The camera stopped. Reload the page to use it again, or go on with the mouse.',
    detectorLost: 'I cannot see you any more. Reload the page to start again, or go on with the mouse.',
    hearing: {
      listening: 'I am listening in English',
      noMicrophone: 'I have no microphone. Press the atoms in the table.',
      unavailable: 'This browser does not pass me your voice. Open the page in Chrome, or press the atoms in the table.',
      noService: 'I cannot reach the service that understands your voice. Check the connection or try Chrome. Meanwhile, press the atoms in the table.',
    },
    hints: {
      showHand: 'Hold out your hand in front of the camera',
      say: 'Say “oxygen”',
      sayAnother: 'Say another atom and it bonds',
      press: 'Press an atom in the table',
      pressAnother: 'Press another atom and it bonds',
      tilt: 'Tilt your hand to pour it',
      gas: 'Bring it close to the candle',
      notYet: 'For now there are hydrogen, oxygen and carbon',
      cannotHear: 'I cannot hear you. Check the microphone, or press the atoms in the table',
      notUnderstood: 'I do not catch any atom. ¿Hablás en español? Tocá ES',
    },
    headHints: {
      showHand: 'Stand in front of the camera',
      gas: 'Bend down and bring it close to the candle',
    },
  },
};

/**
 * What the speech recognition has to expect: the accent of the browser if it has one of this
 * language. Not the ones that are a whole region, like `es-419`, that some do not know.
 */
export function speechLocale(lang: PageLang, browserLangs: readonly string[]): string {
  const accent = new RegExp(`^${lang}-[a-z]{2}$`, 'i');
  return resolveLang(browserLangs.find((each) => accent.test(each)) ?? lang);
}

/** The first language of the browser that the page speaks, and English if it speaks none. */
export function pageLang(browserLangs: readonly string[]): PageLang {
  for (const browserLang of browserLangs) {
    const lang = PAGE_LANGS.find((each) => each === browserLang.toLowerCase().split('-')[0]);
    if (lang) return lang;
  }
  return 'en';
}
