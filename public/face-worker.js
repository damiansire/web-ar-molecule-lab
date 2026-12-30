/*
 * Classic worker that looks for faces. The same as `hands-worker.js`, which explains why it
 * is a classic one and why its files arrive already downloaded.
 *
 * Its messages are typed in `src/atoms/face-worker-protocol.ts`, and these have to be the same:
 *   main → worker: { type:'init', files } | { type:'frame', bitmap, timestamp, strip }
 *   worker → main: { type:'ready' } | { type:'error', message } | { type:'result', faces, look }
 */
importScripts('no-network.js');

let detector = null;
// MediaPipe wants every timestamp to be later than the one before.
let lastTimestamp = 0;
/** One bad frame is nothing. This many in a row, and it will not read any more. */
const MOST_BAD_FRAMES = 10;
let badFrames = 0;
/** If not even the first one could be read, the page has to know before the game starts. */
let hasRead = false;

self.onmessage = async ({ data }) => {
  if (data.type === 'init') await start(data.files);
  if (data.type === 'frame') look(data.bitmap, { timestamp: data.timestamp, strip: data.strip });
};

async function start({ bundle, wasmLoader, wasmBinary, model }) {
  const urls = [];
  const urlOf = (file) => {
    urls.push(URL.createObjectURL(file));
    return urls.at(-1);
  };
  try {
    const { FaceDetector } = await import(urlOf(bundle));
    detector = await FaceDetector.createFromOptions(
      { wasmLoaderPath: urlOf(wasmLoader), wasmBinaryPath: urlOf(wasmBinary) },
      { baseOptions: { modelAssetPath: urlOf(model), delegate: 'GPU' }, runningMode: 'VIDEO' },
    );
    self.postMessage({ type: 'ready' });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err) });
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}

/** `about` goes back as it came: the page has to know which frame the answer is about. */
function look(bitmap, about) {
  lastTimestamp = Math.max(lastTimestamp + 1, about.timestamp);
  let faces = [];
  try {
    faces = detector.detectForVideo(bitmap, lastTimestamp).detections.map(({ keypoints }) => keypoints);
    badFrames = 0;
    hasRead = true;
  } catch (err) {
    console.warn('The face detector could not read a frame:', err);
    if (++badFrames === MOST_BAD_FRAMES || !hasRead) {
      self.postMessage({ type: 'error', message: String(err) });
      return;
    }
  } finally {
    bitmap.close();
  }
  self.postMessage({ type: 'result', faces, look: about });
}
