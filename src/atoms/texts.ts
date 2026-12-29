/** What a person reads on this page. The names of atoms and molecules come from `chemistry.ts`. */
import { resolveLang } from '../voice';
import type { UIKey } from '../i18n';
import type { Hearing } from './listener';
import type { PlayWith } from './place';

export const PAGE_LANGS = ['es', 'en'] as const;
export type PageLang = (typeof PAGE_LANGS)[number];
export const LANG_NAMES: Readonly<Record<PageLang, string>> = { es: 'Español', en: 'English' };

export interface PageTexts {
  readonly title: string;
  readonly lead: Readonly<Record<PlayWith, string>>;
  /** Before the names of what to play with. */
  readonly playWith: string;
  readonly playWithNames: Readonly<Record<PlayWith, string>>;
  readonly start: string;
  readonly mouse: string;
  readonly privacy: string;
  /** Before the names of the languages: the browser only understands the one that it expects. */
  readonly speakIn: string;
  readonly reset: string;
  readonly table: string;
  readonly cameraLost: string;
  readonly detectorLost: string;
  readonly noWebGL: string;
  readonly hearing: Readonly<Record<Exclude<Hearing, 'off'>, string>>;
  readonly hints: Readonly<Record<
    | 'showHand' | 'say' | 'sayAnother' | 'press' | 'pressAnother' | 'gas' | 'notYet' | 'cannotHear'
    | 'notUnderstood',
    string
  >>;
  /** What is said in another way to who plays with the head. */
  readonly headHints: Partial<PageTexts['hints']>;
  readonly headStart: Partial<Record<UIKey, string>>;
}

export const TEXTS: Readonly<Record<PageLang, PageTexts>> = {
  es: {
    title: 'Laboratorio de moléculas',
    lead: {
      hand: 'Estirá la mano, decí un átomo y aparece ahí.',
      head: 'Decí un átomo y aparece sobre tu cabeza.',
    },
    playWith: 'Jugar con',
    playWithNames: { hand: 'La mano', head: 'La cabeza' },
    start: 'Activar la cámara y el micrófono',
    mouse: 'Sin cámara, con el mouse',
    privacy: 'El video no sale de tu computadora. Tu voz la entiende el navegador, y para eso puede mandar el audio a su empresa: Google en Chrome, Microsoft en Edge.',
    speakIn: 'Voy a hablar en',
    reset: 'Empezar de nuevo',
    table: 'Tabla periódica',
    cameraLost: 'Se cortó la cámara. Recargá la página para volver a usarla, o seguí con el mouse.',
    detectorLost: 'Dejé de verte. Recargá la página para volver a empezar, o seguí con el mouse.',
    noWebGL: 'Este navegador no puede dibujar en 3D. Probá con otro, o activá la aceleración por hardware.',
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
    headStart: {
      statusDownload: 'Descargando el detector de caras',
      statusErrModel: 'No se pudo descargar el detector de caras. Revisá tu conexión y probá de nuevo.',
      statusErrDetector: 'El detector de caras no arrancó. Cerrá otras pestañas o programas y probá de nuevo.',
    },
  },
  en: {
    title: 'Molecule Lab',
    lead: {
      hand: 'Hold out your hand, say an atom and it appears there.',
      head: 'Say an atom and it appears over your head.',
    },
    playWith: 'Play with',
    playWithNames: { hand: 'My hand', head: 'My head' },
    start: 'Turn on the camera and the microphone',
    mouse: 'No camera, use the mouse',
    privacy: 'The video never leaves your computer. Your browser understands your voice, and to do so it may send the audio to its company: Google in Chrome, Microsoft in Edge.',
    speakIn: 'I will speak',
    reset: 'Start over',
    table: 'Periodic table',
    cameraLost: 'The camera stopped. Reload the page to use it again, or go on with the mouse.',
    detectorLost: 'I cannot see you any more. Reload the page to start again, or go on with the mouse.',
    noWebGL: 'This browser cannot draw in 3D. Try another one, or turn on hardware acceleration.',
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
      gas: 'Bring it close to the candle',
      notYet: 'For now there are hydrogen, oxygen and carbon',
      cannotHear: 'I cannot hear you. Check the microphone, or press the atoms in the table',
      notUnderstood: 'I do not catch any atom. ¿Hablás en español? Tocá ES',
    },
    headHints: {
      showHand: 'Stand in front of the camera',
      gas: 'Bend down and bring it close to the candle',
    },
    headStart: {
      statusDownload: 'Downloading the face detector',
      statusErrModel: "Couldn't download the face detector. Check your connection and try again.",
      statusErrDetector: "The face detector didn't start. Close other tabs or programs and try again.",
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
