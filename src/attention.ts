import type { AwayReason, Observation } from './types';

export const ALERT_DELAY_MS = 5000;
export const RAMP_MS = 10000;
/** Le regard doit être stable ce temps-là pour annuler (évite les faux retours). */
export const RETURN_MS = 200;
/** En dessous, la perte du visage est ignorée (image ratée). */
export const LOST_MS = 400;

export type Phase = 'watching' | 'countdown' | 'alert' | 'noface';

export interface AttentionState {
  phase: Phase;
  reason: AwayReason | null;
  faceVisible: boolean;
  /** Temps écoulé depuis que le regard a quitté l'écran. */
  awayMs: number;
  /** Progression de l'alerte, de 0 à 1. */
  intensity: number;
}

/** Machine à états pure : aucune dépendance à la caméra, au DOM ou à l'horloge. */
export class AttentionTracker {
  private awaySince: number | null = null;
  private lookingSince: number | null = null;
  private lostSince: number | null = null;
  private reason: AwayReason | null = null;

  update(observation: Observation, now: number): AttentionState {
    if (observation.kind === 'noface') {
      // Visage perdu : un compte à rebours déjà lancé continue, sinon simple bandeau.
      this.lostSince ??= now;
      this.lookingSince = null;
    } else {
      this.lostSince = null;
      if (observation.kind === 'away') {
        this.lookingSince = null;
        this.awaySince ??= now;
        this.reason = observation.reason;
      } else if (this.awaySince !== null) {
        this.lookingSince ??= now;
        if (now - this.lookingSince >= RETURN_MS) this.reset();
      }
    }
    return this.state(now);
  }

  reset() {
    this.awaySince = null;
    this.lookingSince = null;
    this.lostSince = null;
    this.reason = null;
  }

  private state(now: number): AttentionState {
    const faceVisible = this.lostSince === null || now - this.lostSince < LOST_MS;
    if (this.awaySince === null) {
      const phase = faceVisible ? 'watching' : 'noface';
      return { phase, reason: null, faceVisible, awayMs: 0, intensity: 0 };
    }
    const awayMs = now - this.awaySince;
    const alertMs = awayMs - ALERT_DELAY_MS;
    return {
      phase: alertMs >= 0 ? 'alert' : 'countdown',
      reason: this.reason,
      faceVisible,
      awayMs,
      intensity: Math.min(1, Math.max(0, alertMs / RAMP_MS)),
    };
  }
}
