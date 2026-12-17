import type { FaceMeasure, Observation, Vec } from './types';

/** Zone de regard correspondant à l'écran. */
export interface Calibration {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Orientation de la tête face à l'écran. */
  head: Vec;
  /** Au-dessus de ce score, les yeux sont considérés fermés. */
  closedThreshold: number;
  /** Marge de base sous l'écran. Plus serrée : c'est là qu'est le téléphone. */
  marginDown: number;
  /** Vrai si la marge a été apprise sur la position du téléphone. */
  knowsPhone: boolean;
}

/** Réglée en conditions réelles : plus bas, regarder le bord de l'écran déclenche l'alerte. */
export const DEFAULT_TOLERANCE = 13;
/** Le curseur élargit aussi la marge du bas, mais jamais jusqu'au téléphone (70 % du chemin). */
const downScale = (tolerance: number) => Math.min(1.75, tolerance / 6);
const DEFAULT_MARGIN_DOWN = 3;

/** Utilisée tant que l'utilisateur n'a pas calibré : large, caméra au-dessus de l'écran. */
export const DEFAULT_CALIBRATION: Calibration = {
  minX: -5,
  maxX: 5,
  minY: -12,
  maxY: 0,
  head: { x: 0, y: -3 },
  closedThreshold: 0.45,
  marginDown: DEFAULT_MARGIN_DOWN,
  knowsPhone: false,
};

/** Écart de la tête toléré (en plus du réglage), même si les yeux compensent. */
const HEAD_MARGIN = 12;
/** Mesures nécessaires sur chaque cible de calibrage. */
export const MIN_SAMPLES = 4;
const MIN_SPAN = 12;
const MAX_SPAN = 80;
/** En dessous, téléphone et bas de l'écran sont impossibles à distinguer. */
const MIN_PHONE_GAP = 4;
const MAX_MARGIN_DOWN = 8;
const SMOOTHING_MS = 120;

export const gazeOf = (m: FaceMeasure): Vec => ({
  x: m.head.x + m.eyes.x,
  y: m.head.y + m.eyes.y,
});

export function classify(m: FaceMeasure, cal: Calibration, tolerance: number): Observation {
  // D'abord les paupières : yeux fermés, la position de l'iris ne veut rien dire.
  if (m.closed > cal.closedThreshold) return { kind: 'away', reason: 'closed' };

  const headOffset = Math.max(Math.abs(m.head.x - cal.head.x), Math.abs(m.head.y - cal.head.y));
  if (headOffset > HEAD_MARGIN + tolerance) return { kind: 'away', reason: 'head' };

  const gaze = gazeOf(m);
  const overX = Math.max(cal.minX - gaze.x, gaze.x - cal.maxX) - tolerance;
  const below = cal.minY - gaze.y - cal.marginDown * downScale(tolerance);
  const overY = Math.max(below, gaze.y - cal.maxY - tolerance);
  if (overX <= 0 && overY <= 0) return { kind: 'looking' };

  // Tête ou yeux : on désigne ce qui contribue le plus sur l'axe en défaut.
  const axis = overX > overY ? 'x' : 'y';
  const center = axis === 'x' ? (cal.minX + cal.maxX) / 2 : (cal.minY + cal.maxY) / 2;
  const headPart = Math.abs(m.head[axis] - cal.head[axis]);
  return { kind: 'away', reason: headPart > Math.abs(gaze[axis] - center) / 2 ? 'head' : 'eyes' };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Lisse les angles pour absorber le tremblement de la détection. */
export class Smoother {
  private last: FaceMeasure | null = null;
  private lastTime = 0;

  push(m: FaceMeasure, time: number): FaceMeasure {
    const previous = this.last;
    const k = 1 - Math.exp(-(time - this.lastTime) / SMOOTHING_MS);
    this.lastTime = time;
    this.last = previous
      ? {
          head: { x: mix(previous.head.x, m.head.x, k), y: mix(previous.head.y, m.head.y, k) },
          eyes: { x: mix(previous.eyes.x, m.eyes.x, k), y: mix(previous.eyes.y, m.eyes.y, k) },
          closed: mix(previous.closed, m.closed, k),
        }
      : m;
    return this.last;
  }

  reset() {
    this.last = null;
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const widen = (min: number, max: number): [number, number] => {
  const missing = Math.max(0, MIN_SPAN - (max - min)) / 2;
  return [min - missing, max + missing];
};

/**
 * Construit la zone écran à partir des mesures prises sur chaque cible
 * (la première est le centre), et sur le téléphone si possible.
 * Renvoie null si les mesures sont inexploitables.
 */
export function buildCalibration(
  targets: FaceMeasure[][],
  phone: FaceMeasure[] = [],
): Calibration | null {
  const usable = targets.map((samples) => samples.filter((s) => s.closed < 0.8));
  if (usable.length === 0 || usable.some((samples) => samples.length < MIN_SAMPLES)) return null;

  const xs = usable.map((s) => median(s.map((m) => gazeOf(m).x)));
  const ys = usable.map((s) => median(s.map((m) => gazeOf(m).y)));
  const [minX, maxX] = widen(Math.min(...xs), Math.max(...xs));
  const minY = Math.min(...ys); // jamais élargi vers le bas, pour ne pas englober le téléphone
  const maxY = Math.max(...ys, minY + MIN_SPAN);
  if (maxX - minX > MAX_SPAN || maxY - minY > MAX_SPAN) return null;

  // Limite entre le bas de l'écran et le téléphone, un peu plus près de l'écran.
  const gap = phone.length >= MIN_SAMPLES ? minY - median(phone.map((m) => gazeOf(m).y)) : 0;
  const knowsPhone = gap >= MIN_PHONE_GAP;
  const marginDown = knowsPhone ? Math.min(MAX_MARGIN_DOWN, gap * 0.4) : DEFAULT_MARGIN_DOWN;

  // Regarder le bas de l'écran baisse les paupières : le seuil en tient compte.
  const lids = Math.max(...usable.map((s) => median(s.map((m) => m.closed))));
  return {
    minX,
    maxX,
    minY,
    maxY,
    head: {
      x: median(usable[0].map((m) => m.head.x)),
      y: median(usable[0].map((m) => m.head.y)),
    },
    closedThreshold: Math.min(0.7, Math.max(0.4, lids + 0.15)),
    marginDown,
    knowsPhone,
  };
}
