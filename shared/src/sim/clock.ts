/** Horloge fine pour la mesure des performances (navigateur et Node), sans dépendre des types du DOM ni de Node. */
export const clockMs = (): number => (globalThis as { performance?: { now(): number } }).performance?.now() ?? Date.now();
