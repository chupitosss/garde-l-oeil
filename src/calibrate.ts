import { buildCalibration, MIN_SAMPLES, type Calibration } from './gaze';
import type { FaceMeasure } from './types';

const SETTLE_MS = 800;
const COLLECT_MS = 900;
/** Sur une machine lente, on attend davantage pour avoir assez de mesures. */
const MAX_COLLECT_MS = 3000;
/** Le temps de lire la consigne et de baisser les yeux. */
const PHONE_SETTLE_MS = 4000;
const FAILED =
  'Calibrage raté : garde ton visage visible et suis le point des yeux, puis réessaie.';
// Centre d'abord, puis les quatre coins (en % de l'écran).
const TARGETS = [
  [50, 50],
  [4, 6],
  [96, 6],
  [96, 94],
  [4, 94],
];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Déplace une cible à l'écran et enregistre le regard sur chaque position. */
export class Calibrator {
  private samples: FaceMeasure[] | null = null;
  private cancelled = false;

  /** À brancher sur chaque image analysée. */
  feed(measure: FaceMeasure | null) {
    if (measure) this.samples?.push(measure);
  }

  cancel() {
    this.cancelled = true;
  }

  /** Renvoie null si annulé, lève une erreur si les mesures sont inexploitables. */
  async run(dot: HTMLElement, text: HTMLElement, chime: () => void): Promise<Calibration | null> {
    const targets: FaceMeasure[][] = [];
    text.textContent = "Suis le point des yeux, comme si tu travaillais. Échap pour annuler.";
    dot.hidden = false;
    for (const [left, top] of TARGETS) {
      dot.style.left = `${left}%`;
      dot.style.top = `${top}%`;
      dot.classList.remove('collecting');
      await wait(SETTLE_MS);
      if (this.cancelled) return null;
      dot.classList.add('collecting');
      const samples = await this.collect();
      if (this.cancelled) return null;
      if (samples.length < MIN_SAMPLES) throw new Error(FAILED);
      targets.push(samples);
    }

    text.textContent =
      "Maintenant, regarde ton téléphone là où tu le tiens d'habitude. Un bip te dira quand revenir.";
    dot.hidden = true;
    await wait(PHONE_SETTLE_MS);
    if (this.cancelled) return null;
    const phone = await this.collect();
    if (this.cancelled) return null;
    chime();

    const calibration = buildCalibration(targets, phone);
    if (!calibration) throw new Error(FAILED);
    return calibration;
  }

  private async collect(): Promise<FaceMeasure[]> {
    const samples: FaceMeasure[] = [];
    this.samples = samples;
    const started = performance.now();
    do {
      await wait(COLLECT_MS);
    } while (
      !this.cancelled &&
      samples.length < MIN_SAMPLES &&
      performance.now() - started < MAX_COLLECT_MS
    );
    this.samples = null;
    return samples;
  }
}
