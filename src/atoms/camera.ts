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
