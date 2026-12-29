// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"

export interface LoadedForSegment<T> {
  readonly segment: string;
  readonly value: T;
}

/** @throws {never} */
export function loadedForSegment<T>(segment: string, loaded: LoadedForSegment<T> | undefined, read: T | undefined): T | undefined {
  return loaded !== undefined && loaded.segment === segment ? loaded.value : read;
}
