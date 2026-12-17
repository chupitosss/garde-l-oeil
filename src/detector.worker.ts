import './network-guard'; // doit rester le premier import
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { measureFace } from './measure';
import type { Connection, WorkerRequest, WorkerResponse } from './types';

const post = (message: WorkerResponse, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer });

let landmarker: FaceLandmarker | null = null;

async function init(wasmBase: string, modelUrl: string) {
  const fileset = await FilesetResolver.forVisionTasks(wasmBase, true);
  const create = async (delegate: 'GPU' | 'CPU') => {
    const created = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelUrl, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    // La toute première analyse compile les programmes du GPU (plusieurs secondes) :
    // on la déclenche ici, sur une image vide, plutôt que devant l'utilisateur.
    const blank = new OffscreenCanvas(640, 480);
    blank.getContext('2d');
    created.detectForVideo(blank, performance.now());
    return created;
  };

  let delegate: 'GPU' | 'CPU' = 'GPU';
  try {
    landmarker = await create('GPU');
  } catch (error) {
    console.warn('GPU indisponible, passage sur le processeur.', error);
    delegate = 'CPU';
    landmarker = await create('CPU');
  }

  const contours: Connection[] = [
    ...FaceLandmarker.FACE_LANDMARKS_CONTOURS,
    ...FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS,
    ...FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS,
  ].map((c) => [c.start, c.end]);
  post({ type: 'ready', delegate, contours });
}

function detect(bitmap: ImageBitmap, time: number) {
  const started = performance.now();
  const { width, height } = bitmap;
  try {
    const result = landmarker!.detectForVideo(bitmap, time);
    const points = result.faceLandmarks[0];
    const matrix = result.facialTransformationMatrixes[0];
    const shapes = result.faceBlendshapes[0];
    if (!points || !matrix || !shapes) {
      const inferenceMs = performance.now() - started;
      post({ type: 'result', frame: { landmarks: null, measure: null, inferenceMs } });
      return;
    }
    const landmarks = new Float32Array(points.length * 3);
    points.forEach((p, i) => landmarks.set([p.x, p.y, p.z], i * 3));
    const measure = measureFace(points, matrix.data, shapes.categories, width, height);
    const inferenceMs = performance.now() - started;
    post({ type: 'result', frame: { landmarks, measure, inferenceMs } }, [landmarks.buffer]);
  } finally {
    bitmap.close();
  }
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'init') await init(data.wasmBase, data.modelUrl);
    else detect(data.bitmap, data.time);
  } catch (error) {
    post({ type: 'error', message: String(error), fatal: data.type === 'init' });
  }
};
