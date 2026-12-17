const MESSAGES: Record<string, string> = {
  NotAllowedError:
    "L'accès à la caméra a été refusé. Autorise-la depuis l'icône à gauche de l'adresse du site, puis réessaie.",
  NotFoundError: 'Aucune caméra détectée. Branche une webcam, puis réessaie.',
  NotReadableError:
    'La caméra est déjà utilisée par un autre logiciel (Teams, Discord, OBS…). Ferme-le, puis réessaie.',
};

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices) {
    throw new Error('La caméra nécessite une adresse sécurisée (https ou localhost).');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
        facingMode: 'user',
      },
      audio: false,
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    throw new Error(MESSAGES[name] ?? `La caméra n'a pas pu démarrer (${name || error}).`);
  }
  try {
    video.srcObject = stream;
    await Promise.race([
      video.play(),
      new Promise((_, reject) => {
        stream.getVideoTracks()[0].onended = () => reject(new Error('La caméra a été débranchée.'));
      }),
    ]);
  } catch (error) {
    closeCamera(stream); // sinon le voyant de la caméra resterait allumé
    video.srcObject = null;
    throw error;
  }
  return stream;
}

export function closeCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}
