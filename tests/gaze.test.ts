import { expect, test } from 'vitest';
import { beepFor } from '../src/alarm';
import { buildCalibration, classify, DEFAULT_CALIBRATION, DEFAULT_TOLERANCE } from '../src/gaze';
import { eyeAngles, headAngles } from '../src/measure';
import type { FaceMeasure } from '../src/types';

const face = (hx = 0, hy = 0, ex = 0, ey = 0, closed = 0.1): FaceMeasure => ({
  head: { x: hx, y: hy },
  eyes: { x: ex, y: ey },
  closed,
});
const on = (m: FaceMeasure, cal = DEFAULT_CALIBRATION) => classify(m, cal, DEFAULT_TOLERANCE);
const repeat = (m: FaceMeasure) => Array.from({ length: 10 }, () => m);

test('cas de base', () => {
  expect(on(face())).toEqual({ kind: 'looking' });
  expect(on(face(45))).toEqual({ kind: 'away', reason: 'head' });
  expect(on(face(0, 0, 35))).toEqual({ kind: 'away', reason: 'eyes' });
  expect(on(face(0, 0, 0, 0, 0.9))).toEqual({ kind: 'away', reason: 'closed' });
});

test('tête un peu tournée, compensée par les yeux : regarde l’écran', () => {
  expect(on(face(17, 0, -16))).toEqual({ kind: 'looking' });
});

test('tête franchement tournée : alerte même si les yeux compensent', () => {
  expect(on(face(30, 0, -28))).toEqual({ kind: 'away', reason: 'head' });
});

test('le calibrage recentre la zone (caméra décalée)', () => {
  const cal = buildCalibration([
    repeat(face(20, -10)),
    repeat(face(20, -10, 12, 8)),
    repeat(face(20, -10, -12, 8)),
    repeat(face(20, -10, -12, -8, 0.5)),
    repeat(face(20, -10, 12, -8, 0.5)),
  ])!;
  expect(on(face(20, -10), cal).kind).toBe('looking');
  expect(on(face(-12, 0), cal).kind).toBe('away');
  expect(on(face(20, -10, 0, -8, 0.6), cal).kind).toBe('looking');
});

test('le téléphone est distingué du bas de l’écran', () => {
  const screen = [face(0, -6), face(0, -6, -10, 4), face(0, -6, 10, 4), face(0, -6, 10, -5), face(0, -6, -10, -5)];
  const cal = buildCalibration(screen.map(repeat), repeat(face(0, -14, 0, -6)))!;
  expect(cal.knowsPhone).toBe(true);
  expect(on(face(0, -6, 0, -5), cal).kind).toBe('looking'); // bas de l'écran
  expect(on(face(17, -6, 5, 0), cal).kind).toBe('looking'); // juste à côté de l'écran
  // Pas tout à fait aussi bas que le téléphone, même avec le curseur au maximum.
  expect(classify(face(0, -13, 0, -5), cal, 20).kind).toBe('away');
  expect(buildCalibration(screen.map(repeat), repeat(face(0, -6, 0, -6)))!.knowsPhone).toBe(false);
});

test('calibrage refusé si le visage manque ou si les angles sont absurdes', () => {
  expect(buildCalibration([repeat(face()), []])).toBeNull();
  expect(buildCalibration([repeat(face(-60)), repeat(face(60))])).toBeNull();
});

test('angles de la tête depuis la matrice', () => {
  const a = Math.PI / 6;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const matrix = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  expect(headAngles(matrix).x).toBeCloseTo(30);
  expect(headAngles(matrix).y).toBeCloseTo(0);
});

test('angles des yeux depuis l’iris', () => {
  const points = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const put = (i: number, x: number) => (points[i] = { x: x / 100, y: 0.5 });
  put(33, 20);
  put(133, 30);
  put(468, 27);
  put(362, 60);
  put(263, 70);
  put(473, 67);
  const { x, y } = eyeAngles(points, 100, 100);
  expect(x).toBeCloseTo(30);
  expect(y).toBeCloseTo(-10);
});

test('les bips montent et restent plafonnés', () => {
  const steps = [0, 0.25, 0.5, 0.75, 1].map(beepFor);
  for (let i = 1; i < steps.length; i++) {
    expect(steps[i].gain).toBeGreaterThan(steps[i - 1].gain);
    expect(steps[i].frequency).toBeGreaterThan(steps[i - 1].frequency);
    expect(steps[i].period).toBeLessThan(steps[i - 1].period);
  }
  expect(beepFor(5).gain).toBeLessThanOrEqual(0.4);
});
