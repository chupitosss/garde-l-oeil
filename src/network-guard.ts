// MediaPipe contient un envoi de statistiques vers Google. On le bloque :
// depuis le worker, seules les requêtes vers notre propre site passent.
const realFetch = self.fetch.bind(self);

self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href);
  if (url.origin !== self.location.origin) {
    return Promise.reject(new TypeError(`Requête externe bloquée : ${url.origin}`));
  }
  return realFetch(input, init);
};

export {};
