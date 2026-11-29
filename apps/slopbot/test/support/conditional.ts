// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit"

export interface ConditionalRead {
  readonly page: string;
  readonly status: number;
}

export interface Conditional {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly reads: ReadonlyArray<ConditionalRead>;
}

/** @throws {never} */
export function conditionalGitHub(fetch: typeof globalThis.fetch, etag: string): Conditional {
  const reads: ConditionalRead[] = [];
  return {
    reads,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method !== "GET" || url.host !== "api.github.com") return fetch(request);
      const page = `${url.pathname}${url.search}`;
      if (request.headers.get("if-none-match") === etag) {
        reads.push({ page, status: 304 });
        return new Response(null, { status: 304, headers: { etag } });
      }
      const answer = await fetch(request);
      reads.push({ page, status: answer.status });
      if (answer.status !== 200) return answer;
      const headers = new Headers(answer.headers);
      headers.set("etag", etag);
      return new Response(await answer.arrayBuffer(), { status: 200, headers });
    },
  };
}
