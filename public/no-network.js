/*
 * The first thing that runs in the workers of the detectors: from here on they cannot call anybody.
 *
 * Everything they need arrives already downloaded (see `src/model-files.ts`), so whatever else wants
 * to leave is not ours. Since its version 1.1 MediaPipe tells Google once a minute which detector is
 * used and how long it takes, and this page says that nothing but the voice leaves the computer.
 *
 * The policy of the page (see `vite.config.ts`) does not reach a worker: its own would have to come
 * in a header, and GitHub Pages sends none.
 */
{
  const fetchFromHere = self.fetch.bind(self);
  self.fetch = (resource, options) => {
    const { protocol, origin } = new URL(resource.url ?? resource, self.location.href);
    if (protocol === 'blob:' || protocol === 'data:') return fetchFromHere(resource, options);
    return Promise.reject(new TypeError(`The detectors do not use the network: ${origin}`));
  };
}
