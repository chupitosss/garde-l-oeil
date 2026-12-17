import type { FaceMeasure, Vec } from './types';

export interface Point {
  x: number;
  y: number;
}

const DEG = 180 / Math.PI;
/** Largeur moyenne d'un œil (coin à coin) et rayon du globe oculaire, en mm. */
const EYE_WIDTH_MM = 30;
const EYE_RADIUS_MM = 12;
/** Regard droit devant, l'iris se trouve un peu au-dessus de la ligne des coins de l'œil. */
const EYE_REST_Y = 10;

// Indices du maillage MediaPipe : [coin, coin, centre de l'iris]
const EYES = [
  [33, 133, 468],
  [362, 263, 473],
] as const;

/** Orientation de la tête à partir de la matrice 4x4 (rangée par colonnes). */
export function headAngles(m: ArrayLike<number>): Vec {
  const [fx, fy, fz] = [m[8], m[9], m[10]];
  return {
    x: Math.atan2(fx, fz) * DEG,
    y: Math.atan2(fy, Math.hypot(fx, fz)) * DEG,
  };
}

/** Rotation des yeux dans leur orbite, déduite du décalage de l'iris. */
export function eyeAngles(points: ArrayLike<Point>, width: number, height: number): Vec {
  let sumX = 0;
  let sumY = 0;
  let sumSize = 0;
  for (const [a, b, iris] of EYES) {
    const ax = points[a].x * width;
    const ay = points[a].y * height;
    const bx = points[b].x * width;
    const by = points[b].y * height;
    // L'œil le plus large à l'image (le moins caché) compte davantage.
    sumX += points[iris].x * width - (ax + bx) / 2;
    sumY += points[iris].y * height - (ay + by) / 2;
    sumSize += Math.hypot(bx - ax, by - ay);
  }
  if (sumSize < 1) return { x: 0, y: 0 };
  const toDegrees = (offset: number) => {
    const sine = ((offset / sumSize) * EYE_WIDTH_MM) / EYE_RADIUS_MM;
    return Math.asin(Math.max(-1, Math.min(1, sine))) * DEG;
  };
  return { x: toDegrees(sumX), y: -toDegrees(sumY) - EYE_REST_Y };
}

export function measureFace(
  points: ArrayLike<Point>,
  matrix: ArrayLike<number>,
  blendshapes: { categoryName: string; score: number }[],
  width: number,
  height: number,
): FaceMeasure {
  const score = (name: string) => blendshapes.find((b) => b.categoryName === name)?.score ?? 0;
  return {
    head: headAngles(matrix),
    eyes: eyeAngles(points, width, height),
    closed: Math.min(score('eyeBlinkLeft'), score('eyeBlinkRight')),
  };
}
