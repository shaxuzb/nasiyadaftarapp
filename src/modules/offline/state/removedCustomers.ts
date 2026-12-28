/** Told of customers another phone removed, so a page open on one can close. */
type Listener = (ids: readonly number[]) => void;

const listeners = new Set<Listener>();

export function reportCustomersRemoved(ids: readonly number[]): void {
  for (const listener of [...listeners]) listener(ids);
}

export function onCustomersRemoved(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
