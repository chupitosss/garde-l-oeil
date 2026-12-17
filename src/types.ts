/** Angles en degrés, vus depuis l'image caméra (non miroir) : x > 0 à droite, y > 0 en haut. */
export interface Vec {
  x: number;
  y: number;
}

/** Mesures extraites d'une image où un visage est présent. */
export interface FaceMeasure {
  head: Vec;
  eyes: Vec;
  /** 0 = yeux ouverts, 1 = fermés (œil le plus ouvert des deux). */
  closed: number;
}

export type AwayReason = 'head' | 'eyes' | 'closed';

export type Observation =
  | { kind: 'looking' }
  | { kind: 'away'; reason: AwayReason }
  | { kind: 'noface' };

export type Connection = [number, number];

export interface DetectionFrame {
  /** x, y, z normalisés, à la suite ; null si aucun visage. */
  landmarks: Float32Array | null;
  measure: FaceMeasure | null;
  inferenceMs: number;
}

export type WorkerRequest =
  | { type: 'init'; wasmBase: string; modelUrl: string }
  | { type: 'frame'; bitmap: ImageBitmap; time: number };

export type WorkerResponse =
  | { type: 'ready'; delegate: 'GPU' | 'CPU'; contours: Connection[] }
  | { type: 'result'; frame: DetectionFrame }
  | { type: 'error'; message: string; fatal: boolean };
