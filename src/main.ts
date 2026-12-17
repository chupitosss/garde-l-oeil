import './style.css';
import { Alarm } from './alarm';
import { annotate } from './annotate';
import { ALERT_DELAY_MS, AttentionTracker, type AttentionState } from './attention';
import { Calibrator } from './calibrate';
import { closeCamera, openCamera } from './camera';
import { Detector } from './detector';
import { classify, DEFAULT_CALIBRATION, Smoother } from './gaze';
import { loadSettings, saveSettings } from './settings';
import type { AwayReason, DetectionFrame } from './types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  home: $('home'),
  homeError: $('home-error'),
  start: $<HTMLButtonElement>('start'),
  live: $('live'),
  video: $<HTMLVideoElement>('video'),
  canvas: $<HTMLCanvasElement>('canvas'),
  banner: $('banner'),
  title: $('status-title'),
  detail: $('status-detail'),
  gauge: $('gauge'),
  calibrate: $<HTMLButtonElement>('calibrate'),
  stop: $<HTMLButtonElement>('stop'),
  notice: $('notice'),
  volume: $<HTMLInputElement>('volume'),
  tolerance: $<HTMLInputElement>('tolerance'),
  perf: $('perf'),
  calibration: $('calibration'),
  calibrationText: $('calibration-text'),
  dot: $('dot'),
  filter: $('filter'),
};

const REASONS: Record<AwayReason, string> = {
  head: 'Ta tête est tournée.',
  eyes: 'Ton regard est ailleurs.',
  closed: 'Tes yeux sont fermés.',
};
const COLORS = { watching: '#4be3a4', countdown: '#ffb84d', alert: '#ffffff', noface: '#ffffff' };

const settings = loadSettings();
const tracker = new AttentionTracker();
const smoother = new Smoother();
let alarm: Alarm | null = null;
let detector: Detector | null = null;
let loading: Promise<Detector> | null = null;
let stream: MediaStream | null = null;
let calibrator: Calibrator | null = null;
let frameTimes: number[] = [];

function setText(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

function render(state: AttentionState) {
  ui.live.dataset.phase = state.phase;
  ui.banner.hidden = state.faceVisible;

  const reason = state.reason ? REASONS[state.reason] : '';
  if (state.phase === 'watching') {
    setText(ui.title, "Tu regardes l'écran");
    setText(ui.detail, '');
  } else if (state.phase === 'noface') {
    setText(ui.title, 'En attente');
    setText(ui.detail, 'Place ton visage face à la caméra.');
  } else if (state.phase === 'countdown') {
    const seconds = Math.ceil((ALERT_DELAY_MS - state.awayMs) / 1000);
    setText(ui.title, "Regarde l'écran");
    setText(ui.detail, `${reason} Alerte dans ${seconds} s.`);
  } else {
    setText(ui.title, 'Reviens !');
    setText(ui.detail, reason);
  }

  ui.gauge.style.transform = `scaleX(${Math.min(1, state.awayMs / ALERT_DELAY_MS)})`;
  // Montée continue, sans clignotement (photosensibilité).
  ui.filter.style.opacity = state.phase === 'alert' ? String(0.12 + 0.63 * state.intensity) : '0';
  if (state.phase === 'alert') alarm?.set(state.intensity);
  else alarm?.stop();
}

function showPerf(inferenceMs: number) {
  const now = performance.now();
  frameTimes.push(now);
  frameTimes = frameTimes.filter((t) => now - t < 2000);
  if (frameTimes.length < 5) return;
  const fps = ((frameTimes.length - 1) * 1000) / (now - frameTimes[0]);
  setText(
    ui.perf,
    `${fps.toFixed(0)} analyses/s, ${inferenceMs.toFixed(0)} ms par image (${detector?.delegate})`,
  );
}

function onFrame({ landmarks, measure, inferenceMs }: DetectionFrame) {
  const now = performance.now();
  showPerf(inferenceMs);
  if (calibrator) {
    calibrator.feed(measure);
    return;
  }
  if (!measure) smoother.reset();
  const smooth = measure && smoother.push(measure, now);
  const calibration = settings.calibration ?? DEFAULT_CALIBRATION;
  const state = tracker.update(
    smooth ? classify(smooth, calibration, settings.tolerance) : { kind: 'noface' },
    now,
  );
  render(state);
  annotate(ui.canvas, ui.video, landmarks, smooth, detector!.contours, COLORS[state.phase]);
}

/** Repart d'un état neutre : plus de filtre, plus de son. */
function clearAlert() {
  tracker.reset();
  smoother.reset();
  ui.filter.style.opacity = '0';
  alarm?.stop();
}

/** Un seul chargement à la fois ; après un échec, le prochain appel réessaie. */
function loadDetector(): Promise<Detector> {
  loading ??= (async () => {
    const created = new Detector();
    created.onFrame = onFrame;
    created.onError = () => {
      created.dispose();
      detector = loading = null;
      stop("L'analyse de l'image a échoué. Réessaie.");
    };
    try {
      await created.load();
    } catch (error) {
      created.dispose();
      loading = null;
      throw error;
    }
    return (detector = created);
  })();
  return loading;
}

function pause() {
  calibrator?.cancel();
  detector?.stop();
  clearAlert();
  setText(ui.title, 'En pause');
  setText(ui.detail, "La caméra n'envoie plus d'image.");
}

function resume() {
  const active = stream && !stream.getVideoTracks()[0].muted && !document.hidden;
  if (active && !ui.live.hidden) detector?.start(ui.video);
}

async function start() {
  ui.start.disabled = true;
  ui.homeError.hidden = true;
  try {
    alarm ??= new Alarm();
    alarm.volume = settings.volume;
    void alarm.unlock();

    setText(ui.start, 'Autorise la caméra…');
    stream = await openCamera(ui.video);
    const track = stream.getVideoTracks()[0];
    track.onended = () => stop('La caméra a été débranchée ou coupée.');
    // Image figée (touche de confidentialité, mise en veille) : ne pas juger sur une vieille image.
    track.onmute = pause;
    track.onunmute = resume;

    setText(ui.start, 'Préparation de la détection…');
    await loadDetector();
    if (!stream) return; // caméra coupée pendant le chargement

    ui.home.hidden = true;
    ui.live.hidden = false;
    delete ui.live.dataset.phase;
    setText(ui.title, 'Analyse en cours…');
    setText(ui.detail, '');
    setText(
      ui.notice,
      settings.calibration ? '' : 'Calibre ton regard (15 s) pour bien détecter quand tu regardes ton téléphone.',
    );
    resume();
  } catch (error) {
    stop(error instanceof Error ? error.message : String(error));
  } finally {
    ui.start.disabled = false;
    setText(ui.start, 'Activer la caméra');
  }
}

function stop(message = '') {
  calibrator?.cancel();
  detector?.stop();
  clearAlert();
  closeCamera(stream);
  stream = null;
  ui.video.srcObject = null;
  ui.live.hidden = true;
  ui.home.hidden = false;
  ui.homeError.hidden = !message;
  setText(ui.homeError, message);
}

async function calibrate() {
  if (calibrator) return;
  clearAlert();
  const current = new Calibrator();
  calibrator = current;
  ui.calibration.hidden = false;
  try {
    // Plein écran : les cibles doivent atteindre les vrais coins de l'écran.
    // Absent de certains navigateurs mobiles, et refusable : on calibre quand même.
    await document.documentElement.requestFullscreen?.().catch(() => {});
    const result = await current.run(ui.dot, ui.calibrationText, () => alarm?.chime());
    if (result) {
      settings.calibration = result;
      saveSettings(settings);
    }
    if (!result) setText(ui.notice, 'Calibrage annulé.');
    else if (result.knowsPhone) setText(ui.notice, 'Calibrage enregistré, téléphone compris.');
    else
      setText(
        ui.notice,
        "Calibrage enregistré, mais ton téléphone est trop proche de l'écran pour être distingué. Recommence en le tenant plus bas.",
      );
  } catch (error) {
    setText(ui.notice, (error as Error).message);
  } finally {
    calibrator = null;
    ui.calibration.hidden = true;
    clearAlert();
    if (document.fullscreenElement) void document.exitFullscreen();
  }
}

ui.start.onclick = () => void start();
ui.stop.onclick = () => stop();
ui.calibrate.onclick = () => void calibrate();

ui.volume.valueAsNumber = settings.volume;
ui.volume.oninput = () => {
  settings.volume = ui.volume.valueAsNumber;
  if (alarm) alarm.volume = settings.volume;
  saveSettings(settings);
};
ui.tolerance.valueAsNumber = settings.tolerance;
ui.tolerance.oninput = () => {
  settings.tolerance = ui.tolerance.valueAsNumber;
  saveSettings(settings);
};

// En plein écran, Échap quitte d'abord le plein écran sans émettre de touche.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) calibrator?.cancel();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') calibrator?.cancel();
});

// Onglet caché : le navigateur ralentit la page, on met en pause proprement.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else resume();
});

// Le premier chargement prend quelques secondes : on le lance pendant la lecture de l'accueil.
// En cas d'échec, l'erreur sera affichée au clic sur « Activer la caméra ».
loadDetector().catch(() => {});
