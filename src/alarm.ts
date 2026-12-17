const TICK_MS = 40;
/** Plafond absolu du volume, curseur au maximum. */
const MAX_GAIN = 0.4;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Réglages d'un bip selon l'intensité (0 à 1) : plus fort, plus aigu, plus rapproché. */
export function beepFor(intensity: number) {
  const k = Math.min(1, Math.max(0, intensity));
  return {
    gain: MAX_GAIN * lerp(0.08, 1, k ** 1.5),
    frequency: lerp(1200, 2800, k),
    duration: lerp(0.12, 0.08, k),
    period: lerp(0.9, 0.16, k),
  };
}

export class Alarm {
  private context = new AudioContext();
  private master = this.context.createGain();
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextBeep = 0;
  private intensity = 0;
  volume = 0.7;

  constructor() {
    this.master.gain.value = 0;
    this.master.connect(this.context.destination);
  }

  /** À appeler depuis un clic : les navigateurs bloquent le son sinon. */
  unlock() {
    return this.context.resume();
  }

  set(intensity: number) {
    this.intensity = intensity;
    if (this.timer !== undefined) return;
    this.nextBeep = 0;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  /** Bip doux, hors alerte. */
  chime() {
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.frequency.value = 880;
    envelope.gain.setValueAtTime(0.25 * this.volume, now);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    oscillator.connect(envelope).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.4);
  }

  stop() {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
    this.fadeTo(0);
  }

  /** Transition de quelques ms : immédiate à l'oreille, mais sans craquement. */
  private fadeTo(volume: number) {
    this.master.gain.cancelScheduledValues(this.context.currentTime);
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.005);
  }

  private tick() {
    this.fadeTo(this.volume);
    const now = this.context.currentTime;
    if (now < this.nextBeep) return;

    const { gain, frequency, duration, period } = beepFor(this.intensity);
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(gain, now + 0.004);
    envelope.gain.setValueAtTime(gain, now + duration - 0.01);
    envelope.gain.linearRampToValueAtTime(0, now + duration);
    oscillator.connect(envelope).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration);
    this.nextBeep = now + period;
  }
}
