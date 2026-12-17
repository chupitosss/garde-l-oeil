import { expect, test } from 'vitest';
import { parseSettings } from '../src/settings';

const defaults = parseSettings(null);

test('réglages abîmés : valeurs par défaut', () => {
  for (const json of ['{', 'null', '[]', '{"calibration":{}}', '{"volume":"abc","tolerance":"6"}']) {
    expect(parseSettings(json)).toEqual(defaults);
  }
});

test('valeurs hors limites ramenées dans les bornes', () => {
  expect(parseSettings('{"volume":50,"tolerance":-3}')).toMatchObject({ volume: 1, tolerance: 2 });
});

test('un calibrage valide est conservé', () => {
  const calibration = { minX: -9, maxX: 9, minY: -8, maxY: 4, head: { x: 1, y: 2 }, closedThreshold: 0.5, marginDown: 4, knowsPhone: true };
  expect(parseSettings(JSON.stringify({ calibration })).calibration).toEqual(calibration);
});
