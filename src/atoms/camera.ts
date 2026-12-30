/** The camera of the person, and the permission for the microphone that is asked for with it. */

const VIDEO: MediaTrackConstraints = {
  facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 },
};

/** Some cameras turn on and give nothing: covered by a switch, or in use somewhere else. */
export const FIRST_IMAGE_LIMIT_MS = 10_000;

export class Camera {
  private readonly video: HTMLVideoElement;
  private readonly onLost: () => void;
  private stream: MediaStream | null = null;
  /** Counts the times it was closed, to know if that happened while the browser was asking. */
  private closed = 0;

  /** `onLost` is called if it stops on its own: unplugged, or taken by another program. */
  constructor(video: HTMLVideoElement, onLost: () => void) {
    this.video = video;
    this.onLost = onLost;
  }

  /**
   * `withMicrophone` asks for both in one question: the speech recognition opens the
   * microphone by itself, and this way the browser does not ask twice.
   * Rejects if it cannot be opened or gives no image, and if it was closed before the person answered.
   */
  async open(withMicrophone: boolean): Promise<void> {
    const closedBefore = this.closed;
    const wasClosed = () => this.closed !== closedBefore;
    const stream = await ask(withMicrophone, wasClosed);
    if (wasClosed()) {
      stop(stream);
      throw new Error('The camera was closed while the browser was asking for it');
    }
    this.stream = stream;
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        this.close();
        this.onLost();
      });
    }
    this.video.srcObject = stream;
    await firstImage(this.video.play());
  }

  close(): void {
    this.closed++;
    if (this.stream) stop(this.stream);
    this.stream = null;
    this.video.srcObject = null;
  }

  /** There is an image to look for hands in. */
  get isLive(): boolean {
    return this.stream !== null && this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  }

  /** `null` until it is known. */
  get aspect(): number | null {
    const { videoWidth, videoHeight } = this.video;
    return videoWidth && videoHeight ? videoWidth / videoHeight : null;
  }
}

/**
 * Tells whether the browser has nothing to ask, now and every time that it changes: a yes from before
 * opens the camera and a no fails, both at once. Not all browsers say it, and then there may be a question.
 */
export async function followPermission(withMicrophone: boolean, onChange: (isSettled: boolean) => void): Promise<void> {
  const { permissions, mediaDevices } = navigator;
  try {
    const camera = await permissions.query({ name: 'camera' });
    const microphone = withMicrophone ? await permissions.query({ name: 'microphone' }) : null;
    const tell = async () => {
      const { hasCamera, hasMicrophone } = await whatThereIs();
      // Both are asked for together, and when one of them cannot be the camera is opened alone.
      const isAsked = camera.state === 'prompt' || (microphone?.state === 'prompt' && hasMicrophone);
      onChange(camera.state === 'denied' || !hasCamera || !isAsked);
    };
    for (const answer of [camera, microphone]) answer?.addEventListener('change', () => void tell());
    mediaDevices.addEventListener('devicechange', () => void tell());
    await tell();
  } catch (err) {
    console.info('This browser does not say if it is going to ask for the camera:', err);
  }
}

/** With neither of them it is a browser that hides what there is, and then they may be there. */
async function whatThereIs(): Promise<{ hasCamera: boolean; hasMicrophone: boolean }> {
  const kinds = (await navigator.mediaDevices.enumerateDevices()).map(({ kind }) => kind);
  const hasCamera = kinds.includes('videoinput');
  const hasMicrophone = kinds.includes('audioinput');
  return hasCamera || hasMicrophone ? { hasCamera, hasMicrophone } : { hasCamera: true, hasMicrophone: true };
}

async function ask(withMicrophone: boolean, wasClosed: () => boolean): Promise<MediaStream> {
  if (!withMicrophone) return navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: false });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: true });
    for (const track of stream.getAudioTracks()) {
      track.stop();
      stream.removeTrack(track);
    }
    return stream;
  } catch (err) {
    if (wasClosed()) throw err;
    console.warn('No camera and microphone together, trying only the camera:', err);
    return ask(false, wasClosed);
  }
}

function firstImage(playing: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The camera gives no image')), FIRST_IMAGE_LIMIT_MS);
    playing.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function stop(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
