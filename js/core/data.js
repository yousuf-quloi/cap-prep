const cache = new Map();

/** loadJSON('stage1/grammar.json') reads /data/stage1/grammar.json once. */
export function loadJSON(path) {
  if (!cache.has(path)) {
    const request = fetch(new URL(`../../data/${path}`, import.meta.url)).then((response) => {
      if (!response.ok) throw new Error(`Could not load data/${path} (${response.status}).`);
      return response.json();
    });
    request.catch(() => cache.delete(path));
    cache.set(path, request);
  }
  return cache.get(path);
}

export function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
