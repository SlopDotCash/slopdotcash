// spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged"
import type { R2Bucket } from "@repo/platform/bindings";

export interface SentRead {
  readonly path: string;
  readonly tag: string | null;
  readonly date: string | null;
}

export interface ScriptedNetwork {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly sent: Array<SentRead>;
  readonly answer: (status: number, body: string, headers: Readonly<Record<string, string>>) => void;
}

/** @throws {never} */
export function scriptedNetwork(): ScriptedNetwork {
  const sent: SentRead[] = [];
  const queued: Array<() => Response> = [];
  return {
    sent,
    answer: (status, body, headers) => {
      queued.push(() => new Response(status === 304 ? null : body, { status, headers }));
    },
    fetch: (request) => {
      const url = new URL(request.url);
      sent.push({ path: `${url.pathname}${url.search}`, tag: request.headers.get("if-none-match"), date: request.headers.get("if-modified-since") });
      const next = queued.shift();
      return Promise.resolve(next === undefined ? new Response("{}", { status: 500 }) : next());
    },
  };
}

/** @throws {never} */
export function failingBucket(): R2Bucket {
  const down = () => Promise.reject(new Error("storage down"));
  return { get: down, put: down, head: down };
}
