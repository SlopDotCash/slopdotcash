// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { createHash } from "node:crypto";

export interface ConditionalRead {
  readonly page: string;
  readonly status: number;
  readonly validator: "etag" | "date" | "none";
}

export interface ConditionalGitHub {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly reads: ReadonlyArray<ConditionalRead>;
}

/** @throws {never} */
export function conditionalGitHub(fetch: typeof globalThis.fetch, lastModified: string): ConditionalGitHub {
  const reads: ConditionalRead[] = [];
  return {
    reads,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method !== "GET" || url.host !== "api.github.com") return fetch(request);
      const page = `${url.pathname}${url.search}`;
      const etag = `"${createHash("sha256").update(`${request.headers.get("authorization") ?? ""}\n${request.url}`).digest("hex")}"`;
      const sentTag = request.headers.get("if-none-match");
      const sentDate = request.headers.get("if-modified-since");
      const validator = sentTag !== null ? "etag" : sentDate !== null ? "date" : "none";
      if (sentTag === etag || (sentTag === null && sentDate === lastModified)) {
        reads.push({ page, status: 304, validator });
        return new Response(null, { status: 304, headers: { etag, "last-modified": lastModified } });
      }
      const answer = await fetch(request);
      reads.push({ page, status: answer.status, validator });
      if (answer.status !== 200) return answer;
      const headers = new Headers(answer.headers);
      headers.set("etag", etag);
      headers.set("last-modified", lastModified);
      return new Response(await answer.arrayBuffer(), { status: 200, headers });
    },
  };
}
