import type { Fetcher } from "./bindings.ts";

/** @throws {never} */
export function fetchVia(fetcher: Fetcher): typeof globalThis.fetch {
  return async (input, init) => fetcher.fetch(new Request(input, init));
}
