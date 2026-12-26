import type { QueryScope } from "./queryKeys";

/**
 * Whether the phone is told of the shop's changes as they happen (the live
 * connection is up), and a way to bring them in now. Kept here, apart from
 * the connection, so a write can use it without knowing about SignalR.
 */
type ChangesReader = (scope: QueryScope) => Promise<boolean>;

let live = false;
let reader: ChangesReader | null = null;

export function setLive(next: boolean): void {
  live = next;
}

export function setChangesReader(next: ChangesReader | null): void {
  reader = next;
}

/** Reads what changed into the screens. False: not done, the caller refetches. */
export async function readChanges(scope: QueryScope): Promise<boolean> {
  if (!reader) return false;
  return reader(scope).catch(() => false);
}

export function isLive(): boolean {
  return live;
}
