/**
 * Internacionalización: textos de UI en los 4 idiomas soportados. Puro (sin DOM),
 * para poder testearlo y reusarlo desde el dominio. Los nombres de elementos y
 * moléculas viven en `chemistry.ts` (uno por idioma); acá solo el chrome de la UI.
 */

export type Lang = 'es' | 'en' | 'it' | 'pt';
export const LANGS: Lang[] = ['es', 'en', 'it', 'pt'];

/** Etiqueta corta para el selector de idioma. */
export const LANG_LABEL: Record<Lang, string> = { es: 'ES', en: 'EN', it: 'IT', pt: 'PT' };

/**
 * Banderas como SVG inline (simplificadas pero reconocibles). A diferencia del
 * emoji, se ven igual en todos los sistemas. Markup propio, seguro para innerHTML.
 */
export const LANG_FLAG_SVG: Record<Lang, string> = {
  es: '<svg viewBox="0 0 3 2" aria-hidden="true"><rect width="3" height="2" fill="#c60b1e"/><rect y="0.5" width="3" height="1" fill="#ffc400"/></svg>',
  en: '<svg viewBox="0 0 60 30" aria-hidden="true"><rect width="60" height="30" fill="#012169"/><path d="M0,0 60,30 M60,0 0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 60,30 M60,0 0,30" stroke="#c8102e" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#c8102e" stroke-width="6"/></svg>',
  it: '<svg viewBox="0 0 3 2" aria-hidden="true"><rect width="3" height="2" fill="#fff"/><rect width="1" height="2" fill="#009246"/><rect x="2" width="1" height="2" fill="#ce2b37"/></svg>',
  pt: '<svg viewBox="0 0 20 14" aria-hidden="true"><rect width="20" height="14" fill="#009b3a"/><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00"/><circle cx="10" cy="7" r="2.6" fill="#002776"/></svg>',
};

/** Nombre del idioma en su propia lengua (para que sea obvio, aunque la bandera no renderice). */
export const LANG_NAME: Record<Lang, string> = { es: 'Español', en: 'English', it: 'Italiano', pt: 'Português' };

export type UIKey =
  | 'title' | 'lead' | 'start' | 'privacy' | 'statusIdle' | 'statusConnecting' | 'statusDownload' | 'statusWarmup' | 'statusReady'
  | 'statusCam' | 'statusErr' | 'statusErrPermission' | 'statusErrNoCamera' | 'statusErrModel' | 'statusErrDetector'
  | 'cauldron' | 'cauldronHint' | 'mix' | 'empty' | 'inventory' | 'inventoryEmpty'
  | 'voiceHint' | 'emptyCauldron' | 'noReaction' | 'emptied' | 'freeHand'
  | 'nothingInHand' | 'handLeft' | 'handRight' | 'hands'
  | 'startManual' | 'manualHint'
  | 'consentTitle' | 'consentBody' | 'consentAccept' | 'consentDecline';

const STRINGS: Record<Lang, Record<UIKey, string>> = {
  es: {
    title: 'Cuenco de Alquimia',
    lead: 'Activá la cámara para jugar.',
    start: 'Activar cámara',
    privacy: '🔒 Corre en tu dispositivo · tu cámara nunca sale de acá',
    statusIdle: 'No se carga nada hasta que empieces.',
    statusConnecting: 'Conectando…',
    statusDownload: 'Descargando el detector de manos',
    statusWarmup: 'Preparando el modelo…',
    statusReady: '✨ Listo — tocá empezar',
    statusCam: 'Pidiendo la cámara…',
    statusErr: 'No se pudo acceder a la cámara. Revisá permisos y recargá.',
    statusErrPermission: 'Permiso de cámara denegado. Dale acceso y recargá.',
    statusErrNoCamera: 'No se encontró ninguna cámara en este dispositivo.',
    statusErrModel: 'No se pudo descargar el detector de manos. Revisá tu conexión y probá de nuevo.',
    statusErrDetector: 'El detector de manos no arrancó. Cerrá otras pestañas o programas y probá de nuevo.',
    cauldron: '⚗ Cuenco',
    cauldronHint: 'acercá un átomo',
    mix: '✨ Mezclar',
    empty: '🗑 Vaciar',
    inventory: 'Inventario',
    inventoryEmpty: 'todavía no creaste nada — combiná átomos en el cuenco',
    voiceHint: 'decí: átomo · “echar” · “mezclar” · “vaciar”',
    emptyCauldron: 'Cuenco vacío',
    noReaction: 'No reacciona',
    emptied: 'Vaciado',
    freeHand: 'mostrá una mano libre',
    nothingInHand: 'Nada en',
    handLeft: 'la mano izquierda',
    handRight: 'la mano derecha',
    hands: 'tus manos',
    startManual: '¿Sin cámara? Jugar con teclado/mouse',
    manualHint: '⌨ flechas: moverte · Enter/click: elegir · M mezclar · C vaciar',
    consentTitle: 'Antes de activar la cámara',
    consentBody: 'Vamos a pedirte permiso de cámara (y micrófono, si querés jugar por voz). El video se procesa enteramente en tu dispositivo y nunca se sube. Si usás la voz, el reconocimiento de voz del navegador puede enviar el audio a su servicio. Podés jugar sin cámara con el modo de teclado/mouse.',
    consentAccept: 'Entendido, continuar',
    consentDecline: 'Cancelar',
  },
  en: {
    title: 'Alchemy Cauldron',
    lead: 'Enable your camera to play.',
    start: 'Enable camera',
    privacy: '🔒 Runs on your device · your camera never leaves it',
    statusIdle: 'Nothing loads until you start.',
    statusConnecting: 'Connecting…',
    statusDownload: 'Downloading the hand detector',
    statusWarmup: 'Warming up the model…',
    statusReady: '✨ Ready — tap to start',
    statusCam: 'Requesting the camera…',
    statusErr: "Couldn't access the camera. Check permissions and reload.",
    statusErrPermission: 'Camera permission denied. Allow access and reload.',
    statusErrNoCamera: 'No camera found on this device.',
    statusErrModel: "Couldn't download the hand detector. Check your connection and try again.",
    statusErrDetector: "The hand detector didn't start. Close other tabs or programs and try again.",
    cauldron: '⚗ Cauldron',
    cauldronHint: 'bring an atom closer',
    mix: '✨ Mix',
    empty: '🗑 Empty',
    inventory: 'Inventory',
    inventoryEmpty: "you haven't made anything yet — combine atoms in the cauldron",
    voiceHint: 'say: atom · “drop” · “mix” · “empty”',
    emptyCauldron: 'Empty cauldron',
    noReaction: 'No reaction',
    emptied: 'Emptied',
    freeHand: 'show a free hand',
    nothingInHand: 'Nothing in',
    handLeft: 'the left hand',
    handRight: 'the right hand',
    hands: 'your hands',
    startManual: 'No camera? Play with keyboard/mouse',
    manualHint: '⌨ arrows: move · Enter/click: pick · M mix · C empty',
    consentTitle: 'Before enabling the camera',
    consentBody: "We're about to ask for camera access (and microphone, if you want to play by voice). Video is processed entirely on your device and never uploaded. If you use voice, your browser's speech recognition may send the audio to its service. You can also play without a camera using keyboard/mouse mode.",
    consentAccept: 'Got it, continue',
    consentDecline: 'Cancel',
  },
  it: {
    title: 'Calderone Alchemico',
    lead: 'Attiva la fotocamera per giocare.',
    start: 'Attiva fotocamera',
    privacy: '🔒 Gira sul tuo dispositivo · la fotocamera non esce mai da qui',
    statusIdle: 'Non si carica niente finché non inizi.',
    statusConnecting: 'Connessione…',
    statusDownload: 'Download del rilevatore di mani',
    statusWarmup: 'Preparazione del modello…',
    statusReady: '✨ Pronto — tocca per iniziare',
    statusCam: 'Richiesta della fotocamera…',
    statusErr: "Impossibile accedere alla fotocamera. Controlla i permessi e ricarica.",
    statusErrPermission: "Permesso fotocamera negato. Consenti l'accesso e ricarica.",
    statusErrNoCamera: 'Nessuna fotocamera trovata su questo dispositivo.',
    statusErrModel: 'Impossibile scaricare il rilevatore di mani. Controlla la connessione e riprova.',
    statusErrDetector: 'Il rilevatore di mani non si è avviato. Chiudi altre schede o programmi e riprova.',
    cauldron: '⚗ Calderone',
    cauldronHint: 'avvicina un atomo',
    mix: '✨ Mescola',
    empty: '🗑 Svuota',
    inventory: 'Inventario',
    inventoryEmpty: 'non hai ancora creato niente — combina atomi nel calderone',
    voiceHint: 'dì: atomo · “metti” · “mescola” · “svuota”',
    emptyCauldron: 'Calderone vuoto',
    noReaction: 'Nessuna reazione',
    emptied: 'Svuotato',
    freeHand: 'mostra una mano libera',
    nothingInHand: 'Niente in',
    handLeft: 'la mano sinistra',
    handRight: 'la mano destra',
    hands: 'le tue mani',
    startManual: 'Niente fotocamera? Gioca con tastiera/mouse',
    manualHint: '⌨ frecce: muoviti · Invio/click: scegli · M mescola · C svuota',
    consentTitle: 'Prima di attivare la fotocamera',
    consentBody: 'Stiamo per chiedere il permesso della fotocamera (e del microfono, se vuoi giocare con la voce). Il video viene elaborato interamente sul tuo dispositivo e non viene mai caricato. Se usi la voce, il riconoscimento vocale del browser potrebbe inviare l’audio al suo servizio. Puoi anche giocare senza fotocamera con la modalità tastiera/mouse.',
    consentAccept: 'Capito, continua',
    consentDecline: 'Annulla',
  },
  pt: {
    title: 'Caldeirão de Alquimia',
    lead: 'Ative a câmera para jogar.',
    start: 'Ativar câmera',
    privacy: '🔒 Roda no seu dispositivo · sua câmera nunca sai daqui',
    statusIdle: 'Nada carrega até você começar.',
    statusConnecting: 'Conectando…',
    statusDownload: 'Baixando o detector de mãos',
    statusWarmup: 'Preparando o modelo…',
    statusReady: '✨ Pronto — toque para começar',
    statusCam: 'Pedindo a câmera…',
    statusErr: 'Não foi possível acessar a câmera. Verifique as permissões e recarregue.',
    statusErrPermission: 'Permissão de câmera negada. Permita o acesso e recarregue.',
    statusErrNoCamera: 'Nenhuma câmera encontrada neste dispositivo.',
    statusErrModel: 'Não foi possível baixar o detector de mãos. Verifique sua conexão e tente de novo.',
    statusErrDetector: 'O detector de mãos não iniciou. Feche outras abas ou programas e tente de novo.',
    cauldron: '⚗ Caldeirão',
    cauldronHint: 'aproxime um átomo',
    mix: '✨ Misturar',
    empty: '🗑 Esvaziar',
    inventory: 'Inventário',
    inventoryEmpty: 'você ainda não criou nada — combine átomos no caldeirão',
    voiceHint: 'diga: átomo · “jogar” · “misturar” · “esvaziar”',
    emptyCauldron: 'Caldeirão vazio',
    noReaction: 'Sem reação',
    emptied: 'Esvaziado',
    freeHand: 'mostre uma mão livre',
    nothingInHand: 'Nada em',
    handLeft: 'a mão esquerda',
    handRight: 'a mão direita',
    hands: 'suas mãos',
    startManual: 'Sem câmera? Jogue com teclado/mouse',
    manualHint: '⌨ setas: mover · Enter/clique: escolher · M misturar · C esvaziar',
    consentTitle: 'Antes de ativar a câmera',
    consentBody: 'Vamos pedir acesso à câmera (e ao microfone, se você quiser jogar por voz). O vídeo é processado inteiramente no seu dispositivo e nunca é enviado. Se você usar a voz, o reconhecimento de voz do navegador pode enviar o áudio ao seu serviço. Você também pode jogar sem câmera usando o modo teclado/mouse.',
    consentAccept: 'Entendi, continuar',
    consentDecline: 'Cancelar',
  },
};

/** Texto de UI para un idioma y clave. */
export function t(lang: Lang, key: UIKey): string {
  return STRINGS[lang][key];
}

/** Detecta el idioma soportado a partir de un tag BCP-47 (ej. "pt-BR" → "pt"). */
export function detectLang(raw: string | null | undefined): Lang {
  const base = (raw ?? '').trim().toLowerCase().split('-')[0];
  return (LANGS as string[]).includes(base) ? (base as Lang) : 'en';
}
