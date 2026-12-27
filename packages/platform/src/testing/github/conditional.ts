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

function tagMatches(sent: string | null, etag: string): boolean {
  if (sent === null) return false;
  return sent.split(",").some((candidate) => {
    const tag = candidate.trim();
    return tag === "*" || (tag.startsWith("W/") ? tag.slice(2) : tag) === etag;
  });
}

/** @throws {never} */
export function conditionalGitHub(fetch: typeof globalThis.fetch, lastModified: string): ConditionalGitHub {
  const reads: ConditionalRead[] = [];
  const served = new Map<string, string>();
  return {
    reads,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method !== "GET" || url.host !== "api.github.com") return fetch(request);
      const page = `${url.pathname}${url.search}`;
      const sentTag = request.headers.get("if-none-match");
      const sentDate = request.headers.get("if-modified-since");
      const validator = sentTag !== null ? "etag" : sentDate !== null ? "date" : "none";
      const answer = await fetch(request);
      if (answer.status !== 200) {
        reads.push({ page, status: answer.status, validator });
        return answer;
      }
      const body = await answer.arrayBuffer();
      const content = createHash("sha256").update(new Uint8Array(body)).digest("hex");
      const etag = `"${createHash("sha256").update(`${request.headers.get("authorization") ?? ""}\n${request.url}\n${content}`).digest("hex")}"`;
      const unchanged = tagMatches(sentTag, etag) || (sentTag === null && sentDate === lastModified && (served.get(page) ?? content) === content);
      served.set(page, content);
      reads.push({ page, status: unchanged ? 304 : 200, validator });
      if (unchanged) return new Response(null, { status: 304, headers: { etag, "last-modified": lastModified } });
      const headers = new Headers(answer.headers);
      headers.set("etag", etag);
      headers.set("last-modified", lastModified);
      return new Response(body, { status: 200, headers });
    },
  };
}
