export interface RateLimited {
  readonly starts: number[];
  readonly fetch: typeof fetch;
}

/** @throws {never} */
export function rateLimited(windowMs: number, refusals: number, retryAfter?: string): RateLimited {
  const starts: number[] = [];
  let left = refusals;
  let last = Number.NEGATIVE_INFINITY;
  return {
    starts,
    fetch: () => {
      const now = performance.now();
      const burst = now - last < windowMs;
      last = now;
      starts.push(now);
      if (burst || left > 0) {
        left -= 1;
        return Promise.resolve(new Response("", { status: 429, ...(retryAfter === undefined ? {} : { headers: { "retry-after": retryAfter } }) }));
      }
      return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: 7 }), { status: 200 }));
    },
  };
}
