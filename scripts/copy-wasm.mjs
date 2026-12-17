// Copie le moteur MediaPipe dans public/ pour l'héberger nous-mêmes (aucun CDN).
import { cpSync, mkdirSync } from 'node:fs';

const from = 'node_modules/@mediapipe/tasks-vision/wasm/';
mkdirSync('public/wasm', { recursive: true });
for (const ext of ['js', 'wasm']) {
  const file = `vision_wasm_module_internal.${ext}`;
  cpSync(from + file, `public/wasm/${file}`);
}
// Licence Apache 2.0 : elle doit accompagner les fichiers redistribués.
cpSync('node_modules/@mediapipe/tasks-vision/LICENSE', 'public/wasm/LICENSE.txt');
