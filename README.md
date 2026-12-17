# Garde l'œil

Une page web qui surveille ton regard par la webcam. Si tu quittes l'écran des yeux plus de 5 secondes, un filtre rouge et des bips montent en intensité jusqu'à ce que tu reviennes.

L'image est analysée dans le navigateur. Elle n'est ni enregistrée ni envoyée, et les statistiques d'usage de MediaPipe sont bloquées.

## Lancer

Sous Windows, double-clique sur `Lancer.cmd` s'il y a un Node dans `.tools/node` ou sur la machine. Sinon, avec Node.js installé :

```
npm install
npm run dev
```

Autres commandes : `npm test` (tests) et `npm run build` (version à publier, dans `dist/`).

## Fonctionnement

```
caméra → worker MediaPipe → mesures → classement → machine à états → filtre, son, bandeau
```

| Fichier | Rôle |
|---|---|
| `src/detector.worker.ts` | Analyse du visage, hors du fil principal |
| `src/measure.ts` | Angles de la tête et des yeux, fermeture des paupières |
| `src/gaze.ts` | Calibrage et décision « regarde / ne regarde pas » |
| `src/attention.ts` | Délais, alerte, perte du visage |
| `src/alarm.ts` | Bips |
| `src/main.ts` | Interface |

Les réglages principaux sont des constantes en haut de `attention.ts` (délais) et `gaze.ts` (seuils).

## Limites

- Un regard juste à côté du bord de l'écran n'est pas distingué de façon fiable. Le calibrage aide.
- La surveillance se met en pause quand l'onglet est caché.
- Le filtre ne couvre que la page.

## Crédits

Détection du visage : [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) (Google, licence Apache 2.0).
