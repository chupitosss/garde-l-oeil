import { DEFAULT_TOLERANCE, type Calibration } from './gaze';

export interface Settings {
  volume: number;
  tolerance: number;
  calibration: Calibration | null;
}

const KEY = 'garde-l-oeil';
const DEFAULTS: Settings = { volume: 0.7, tolerance: DEFAULT_TOLERANCE, calibration: null };

const number = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

function isCalibration(value: any): value is Calibration {
  const { minX, maxX, minY, maxY, head, closedThreshold, marginDown, knowsPhone } =
    value ?? {};
  const numbers = [minX, maxX, minY, maxY, head?.x, head?.y, closedThreshold, marginDown];
  return typeof knowsPhone === 'boolean' && numbers.every(Number.isFinite);
}

/** Les données stockées peuvent être abîmées ou venir d'une ancienne version : on vérifie tout. */
export function parseSettings(json: string | null): Settings {
  let raw: any = null;
  try {
    raw = JSON.parse(json ?? '{}');
  } catch {
    // Illisible : valeurs par défaut.
  }
  return {
    volume: number(raw?.volume, 0, 1, DEFAULTS.volume),
    tolerance: number(raw?.tolerance, 2, 20, DEFAULTS.tolerance),
    calibration: isCalibration(raw?.calibration) ? raw.calibration : null,
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULTS }; // stockage interdit par le navigateur
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Stockage désactivé : les réglages ne survivront pas au rechargement.
  }
}
