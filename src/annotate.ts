import { gazeOf } from './gaze';
import type { Connection, FaceMeasure } from './types';

const IRISES = [468, 473];
const RAD = Math.PI / 180;

/** Dessine les contours du visage et la direction du regard par-dessus la vidéo. */
export function annotate(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  landmarks: Float32Array | null,
  measure: FaceMeasure | null,
  contours: Connection[],
  color: string,
) {
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || !measure) return;

  const x = (i: number) => landmarks[i * 3] * width;
  const y = (i: number) => landmarks[i * 3 + 1] * height;

  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = width / 500;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  for (const [a, b] of contours) {
    ctx.moveTo(x(a), y(a));
    ctx.lineTo(x(b), y(b));
  }
  ctx.stroke();

  const gaze = gazeOf(measure);
  const length = Math.hypot(x(263) - x(33), y(263) - y(33)) * 1.2;
  ctx.globalAlpha = 1;
  ctx.lineWidth = width / 200;
  ctx.beginPath();
  for (const iris of IRISES) {
    ctx.moveTo(x(iris), y(iris));
    ctx.lineTo(
      x(iris) + Math.sin(gaze.x * RAD) * length,
      y(iris) - Math.sin(gaze.y * RAD) * length,
    );
  }
  ctx.stroke();
}
