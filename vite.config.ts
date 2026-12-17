import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // chemins relatifs : fonctionne aussi dans un sous-dossier GitHub Pages
  worker: { format: 'es' },
});
