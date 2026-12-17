import type { Connection, DetectionFrame, WorkerRequest, WorkerResponse } from './types';

const FRAME_INTERVAL_MS = 66; // environ 15 images/s : largement assez pour un délai de 5 s
const MAX_ERRORS = 10;
/** Nombre de tours sans réponse (environ 3 s) avant de déclarer l'analyse bloquée. */
const MAX_WAITING_TICKS = 45;

/** Envoie les images de la vidéo au worker, une seule à la fois. */
export class Detector {
  private worker = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
  private timer: ReturnType<typeof setInterval> | undefined;
  private busy = false;
  private errors = 0;
  private waitingTicks = 0;
  contours: Connection[] = [];
  delegate = '';
  onFrame: (frame: DetectionFrame) => void = () => {};
  onError: (message: string) => void = () => {};

  load(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (event) => {
        const message = event.message ?? '';
        reject(new Error(`La détection n'a pas pu démarrer. ${message}`));
        if (this.delegate) this.onError(message); // déjà démarrée : le rejet est sans effet
      };
      this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
        if (data.type === 'ready') {
          this.contours = data.contours;
          this.delegate = data.delegate;
          resolve();
        } else if (data.type === 'result') {
          this.busy = false;
          this.errors = 0;
          if (this.timer !== undefined) this.onFrame(data.frame);
        } else if (data.fatal) {
          reject(new Error(`La détection n'a pas pu démarrer. ${data.message}`));
        } else {
          this.busy = false;
          console.error(data.message);
          if (++this.errors === MAX_ERRORS) this.onError(data.message);
        }
      };
      this.send({
        type: 'init',
        wasmBase: new URL('wasm', document.baseURI).href,
        modelUrl: new URL('models/face_landmarker.task', document.baseURI).href,
      });
    });
  }

  start(video: HTMLVideoElement) {
    this.stop();
    this.waitingTicks = 0;
    this.timer = setInterval(() => void this.capture(video), FRAME_INTERVAL_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  dispose() {
    this.stop();
    this.worker.terminate();
  }

  private async capture(video: HTMLVideoElement) {
    if (this.busy) {
      if (++this.waitingTicks === MAX_WAITING_TICKS) this.onError('Analyse bloquée');
      return;
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    this.waitingTicks = 0;
    this.busy = true;
    try {
      const bitmap = await createImageBitmap(video);
      this.send({ type: 'frame', bitmap, time: performance.now() }, [bitmap]);
    } catch {
      this.busy = false; // image indisponible : on retentera au prochain tour
    }
  }

  private send(message: WorkerRequest, transfer: Transferable[] = []) {
    this.worker.postMessage(message, transfer);
  }
}
