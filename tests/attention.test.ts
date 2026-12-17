import { expect, test } from 'vitest';
import { AttentionTracker, type AttentionState } from '../src/attention';
import type { Observation } from '../src/types';

const looking: Observation = { kind: 'looking' };
const head: Observation = { kind: 'away', reason: 'head' };
const closed: Observation = { kind: 'away', reason: 'closed' };
const noface: Observation = { kind: 'noface' };

/** Rejoue des séquences [observation, durée] à 50 ms par image. */
function play(...steps: [Observation, number][]): AttentionState {
  const tracker = new AttentionTracker();
  let now = 1000;
  let state = tracker.update(looking, now);
  for (const [observation, duration] of steps) {
    for (const end = now + duration; now < end; ) state = tracker.update(observation, (now += 50));
  }
  return state;
}

test('regarder l’écran ne déclenche rien', () => {
  expect(play([looking, 20000]).phase).toBe('watching');
});

test('compte à rebours puis alerte après 5 s', () => {
  expect(play([head, 4900]).phase).toBe('countdown');
  expect(play([head, 5100])).toMatchObject({ phase: 'alert', reason: 'head' });
});

test('l’intensité monte sur 10 s puis plafonne', () => {
  expect(play([head, 10050]).intensity).toBeCloseTo(0.5, 1);
  expect(play([head, 60000]).intensity).toBe(1);
});

test('le retour du regard coupe l’alerte en 250 ms au plus', () => {
  expect(play([head, 8000], [looking, 250]).phase).toBe('watching');
});

test('un faux retour d’une image n’annule pas le compte à rebours', () => {
  expect(play([closed, 3000], [looking, 50], [closed, 2100]).phase).toBe('alert');
});

test('les clignements ne s’additionnent pas', () => {
  const blinks = Array.from(
    { length: 20 },
    (): [Observation, number][] => [[closed, 200], [looking, 800]],
  );
  expect(play(...blinks.flat()).phase).toBe('watching');
});

test('visage perdu face à l’écran : bandeau sans alerte', () => {
  const state = play([noface, 60000]);
  expect(state).toMatchObject({ phase: 'noface', faceVisible: false, intensity: 0 });
});

test('une image ratée n’affiche pas le bandeau', () => {
  expect(play([noface, 200]).faceVisible).toBe(true);
});

test('visage perdu pendant le compte à rebours : l’alerte vient, avec le bandeau', () => {
  const state = play([head, 300], [noface, 5000]);
  expect(state).toMatchObject({ phase: 'alert', faceVisible: false });
});

test('retour du visage après une absence', () => {
  expect(play([noface, 5000], [looking, 50]).phase).toBe('watching');
  expect(play([noface, 5000], [head, 50]).phase).toBe('countdown');
});
