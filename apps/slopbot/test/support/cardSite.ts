// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
import type { ExecutionContext, Fetcher } from "@repo/platform/bindings";

export const context: ExecutionContext = { waitUntil: () => undefined };

/** @throws {never} */
export function bindingOf(answer: (request: Request) => Promise<Response>): Fetcher {
  return { fetch: async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => await answer(new Request(input, init)) };
}

/** @throws {never} */
export function statusOf(status: number): Fetcher {
  return bindingOf(() => Promise.resolve(new Response(null, { status })));
}

export interface Asked {
  readonly method?: string;
  readonly body?: unknown;
  readonly member?: string;
  readonly origin?: string | null;
  readonly place?: { readonly country?: string; readonly regionCode?: string };
  readonly headers?: Readonly<Record<string, string>>;
}

/** @throws {never} */
export function siteRequest(path: string, asked: Asked = {}): Request {
  const method = asked.method ?? "GET";
  const headers = new Headers(method === "GET" ? {} : { "content-type": "application/json" });
  const origin = asked.origin === undefined ? "https://slop.cash" : asked.origin;
  if (method !== "GET" && origin !== null) headers.set("origin", origin);
  if (asked.member !== undefined) headers.set("x-member", asked.member);
  for (const [name, value] of Object.entries(asked.headers ?? {})) headers.set(name, value);
  const request = new Request(`https://slop.cash${path}`, { method, headers, ...(asked.body === undefined ? {} : { body: JSON.stringify(asked.body) }) });
  return asked.place === undefined ? request : Object.assign(request, { cf: asked.place });
}

/** @throws {never} */
export function stripeNotice(path: string, body: Uint8Array<ArrayBuffer>, signature: string): Request {
  return new Request(`https://slop.cash${path}`, { method: "POST", headers: { "stripe-signature": signature }, body });
}

/** @throws {unknown} */
export async function answerOf(response: Response): Promise<{ readonly status: number; readonly body: Record<string, unknown> }> {
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

/** @throws {never} */
export function operatorRequest(path: string, body: unknown, token?: string, method = "POST"): Request {
  return new Request(`https://slop.cash${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Bearer ${token}` }) },
    ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
}

/** @throws {never} */
export function payeeRequest(origin: string, body: unknown): Request {
  return new Request(`${origin}/v1/card-payee`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
