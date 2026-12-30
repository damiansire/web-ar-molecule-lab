/** What a person reads before the game. */
import type { StartFailureKey } from '../../media-errors';
import type { PlayWith } from '../place';
import type { PageLang } from '../texts';
import type { Way } from './steps';

/** The big line and the one under it. */
export interface Message {
  readonly title: string;
  readonly text: string;
}

export interface StartTexts {
  readonly lead: string;
  readonly choose: string;
  readonly ways: Readonly<Record<Way, string>>;
  /** What each one turns on. */
  readonly uses: Readonly<Record<Way, string>>;
  /** For who already played: one press and they are playing. */
  readonly goOn: Readonly<Record<Way, string>>;
  readonly speaking: Readonly<Record<PageLang, string>>;
  readonly pressing: string;
  /** The two messages about privacy, in short. */
  readonly promise: string;
  readonly language: Message;
  readonly video: Message;
  readonly voice: Message;
  readonly voiceless: Message;
  readonly agreeWithoutVoice: string;
  readonly permission: Message;
  readonly download: Readonly<Record<PlayWith, string>>;
  readonly starting: Message;
  /** Instead of the text of `starting` when it takes long. */
  readonly slow: string;
  readonly soon: string;
  readonly lesson: Readonly<Record<PlayWith, readonly [string, string, string]>>;
  readonly failures: Readonly<Record<StartFailureKey, Message>>;
  readonly undrawable: Message;
  readonly retry: string;
  readonly playWithMouse: string;
  readonly back: string;
}

/** Each one in its own language: whoever does not speak the one of the page has to find theirs. */
export const SPOKEN: Readonly<Record<PageLang, { quoted(word: string): string; readonly promise: string }>> = {
  es: { quoted: (word) => `«${word}»`, promise: 'Voy a hablar en español' },
  en: { quoted: (word) => `“${word}”`, promise: 'I will speak English' },
};

/** Who reads it: with a finger instead of a mouse, or in a browser that does not understand speech. */
export interface Reader {
  readonly isTouch: boolean;
  readonly canHear: boolean;
}

export function startTexts(lang: PageLang, reader: Reader): StartTexts {
  return lang === 'es' ? spanish(reader) : english(reader);
}

function spanish({ isTouch, canHear }: Reader): StartTexts {
  const mouse = isTouch ? 'el dedo' : 'el mouse';
  const device = isTouch ? 'este aparato' : 'tu computadora';
  const usesCamera = canHear ? 'Usa la cámara y el micrófono' : 'Usa la cámara';
  const appears = canHear ? 'Decís un átomo y aparece.' : 'Tocás un átomo en la tabla y aparece.';
  const bonds = canHear ? 'Decís otro y se engancha.' : 'Tocás otro y se engancha.';
  return {
    lead: `${canHear ? 'Decí «oxígeno» o tocalo en la tabla,' : 'Tocá «oxígeno» en la tabla'} y aparece un átomo. `
      + 'Juntá varios y acercalos a la vela.',
    choose: 'Elegí cómo jugar',
    ways: { hand: 'Con la mano', head: 'Con la cabeza', mouse: `Con ${mouse}` },
    uses: { hand: usesCamera, head: usesCamera, mouse: 'Sin cámara ni micrófono' },
    goOn: { hand: 'Seguir con la mano', head: 'Seguir con la cabeza', mouse: `Seguir con ${mouse}` },
    speaking: { es: 'Hablando en español', en: 'Hablando en inglés' },
    pressing: 'Tocando los átomos en la tabla',
    promise: `El video no sale de ${device}.${canHear
      ? ' Tu voz la entiende el navegador, y puede mandarla a Google (Chrome) o Microsoft (Edge).' : ''}`,
    language: {
      title: '¿En qué idioma vas a hablar?',
      text: 'El navegador solo entiende el que elijas. Después te pide la cámara y el micrófono.',
    },
    video: { title: 'Tu video se queda acá', text: `No sale de ${device}.` },
    voice: {
      title: 'Tu voz puede salir',
      text: 'La entiende el navegador, y para eso puede mandar el audio a su empresa: '
        + 'Google en Chrome, Microsoft en Edge.',
    },
    voiceless: {
      title: 'Este navegador no entiende la voz',
      text: 'Vas a tocar los átomos en la tabla. Para decirlos, abrí la página en Chrome.',
    },
    agreeWithoutVoice: 'Seguir así',
    permission: {
      title: 'El navegador te pregunta',
      text: `Arriba, al lado de la dirección. Si preferís no usar la cámara, podés jugar con ${mouse}.`,
    },
    download: {
      hand: 'Descargando lo que reconoce tu mano. Puede tardar medio minuto.',
      head: 'Descargando lo que encuentra tu cara.',
    },
    starting: { title: 'Ya casi', text: 'Preparando la cámara. Son unos segundos.' },
    slow: 'Tarda más de lo normal, pero sigue. Puede llevar un minuto.',
    soon: 'Enseguida te toca a vos',
    lesson: {
      hand: [appears, bonds, 'Lo acercás a la vela… ¿y qué pasa?'],
      head: [appears, bonds, 'Te agachás hacia la vela… ¿y qué pasa?'],
    },
    failures: {
      statusErrPermission: {
        title: 'La cámara está bloqueada',
        text: 'Tocá el ícono que está al lado de la dirección, permitila y probá de nuevo.',
      },
      statusErrNoCamera: { title: 'No encuentro ninguna cámara', text: 'Conectá una y probá de nuevo.' },
      statusErrModel: { title: 'Se cortó la descarga', text: 'Fijate la conexión y probá de nuevo.' },
      statusErrDetector: {
        title: 'El detector no arrancó',
        text: 'Cerrá otras pestañas o programas y probá de nuevo.',
      },
      statusErr: { title: 'La cámara no da imagen', text: 'Fijate si está tapada o si la usa otro programa.' },
    },
    undrawable: {
      title: 'Este navegador no dibuja en 3D',
      text: 'Probá con otro, o activá la aceleración por hardware.',
    },
    retry: 'Probar de nuevo',
    playWithMouse: `Jugar con ${mouse}`,
    back: 'Volver',
  };
}

function english({ isTouch, canHear }: Reader): StartTexts {
  const mouse = isTouch ? 'my finger' : 'the mouse';
  const device = isTouch ? 'this device' : 'your computer';
  const usesCamera = canHear ? 'Uses the camera and microphone' : 'Uses the camera';
  const appears = canHear ? 'Say an atom and it appears.' : 'Press an atom in the table and it appears.';
  const bonds = canHear ? 'Say another one and it bonds.' : 'Press another one and it bonds.';
  return {
    lead: `${canHear ? 'Say “oxygen” or press it in the table,' : 'Press “oxygen” in the table'} and an atom appears. `
      + 'Join a few and bring them to the candle.',
    choose: 'Choose how to play',
    ways: { hand: 'With my hand', head: 'With my head', mouse: `With ${mouse}` },
    uses: { hand: usesCamera, head: usesCamera, mouse: 'No camera or microphone' },
    goOn: { hand: 'Go on with my hand', head: 'Go on with my head', mouse: `Go on with ${mouse}` },
    speaking: { es: 'Speaking Spanish', en: 'Speaking English' },
    pressing: 'Pressing the atoms in the table',
    promise: `The video never leaves ${device}.${canHear
      ? ' Your browser understands your voice, and may send it to Google (Chrome) or Microsoft (Edge).' : ''}`,
    language: {
      title: 'Which language will you speak?',
      text: 'The browser only understands the one you choose. Then it asks for the camera and microphone.',
    },
    video: { title: 'Your video stays here', text: `It never leaves ${device}.` },
    voice: {
      title: 'Your voice may leave',
      text: 'Your browser understands it, and to do so it may send the audio to its company: '
        + 'Google in Chrome, Microsoft in Edge.',
    },
    voiceless: {
      title: 'This browser does not understand speech',
      text: 'You will press the atoms in the table. To say them, open the page in Chrome.',
    },
    agreeWithoutVoice: 'Go on anyway',
    permission: {
      title: 'Your browser is asking',
      text: `At the top, next to the address. If you would rather not use the camera, you can play with ${mouse}.`,
    },
    download: {
      hand: 'Downloading what recognizes your hand. It can take half a minute.',
      head: 'Downloading what finds your face.',
    },
    starting: { title: 'Almost there', text: 'Getting the camera ready. Just a few seconds.' },
    slow: 'It is taking longer than usual, but it goes on. It can take a minute.',
    soon: 'Your turn in a moment',
    lesson: {
      hand: [appears, bonds, 'Bring it to the candle… and then?'],
      head: [appears, bonds, 'Bend down to the candle… and then?'],
    },
    failures: {
      statusErrPermission: {
        title: 'The camera is blocked',
        text: 'Press the icon next to the address, allow it and try again.',
      },
      statusErrNoCamera: { title: 'I cannot find any camera', text: 'Connect one and try again.' },
      statusErrModel: { title: 'The download was cut off', text: 'Check your connection and try again.' },
      statusErrDetector: { title: 'The detector did not start', text: 'Close other tabs or programs and try again.' },
      statusErr: { title: 'The camera gives no image', text: 'Check if it is covered or in use by another program.' },
    },
    undrawable: {
      title: 'This browser does not draw in 3D',
      text: 'Try another one, or turn on hardware acceleration.',
    },
    retry: 'Try again',
    playWithMouse: `Play with ${mouse}`,
    back: 'Back',
  };
}
