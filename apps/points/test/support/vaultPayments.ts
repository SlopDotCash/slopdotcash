interface Page {
  readonly payments: ReadonlyArray<unknown>;
  readonly through: number;
  readonly total: number;
  readonly next: number | null;
}

/** @throws {never} */
export function slopCash(answer: (url: URL, call: number) => Response | TypeError) {
  const urls: string[] = [];
  let calls = 0;
  /** @throws {never} */
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    urls.push(url.href);
    calls += 1;
    const answered = answer(url, calls);
    if (answered instanceof TypeError) return Promise.reject(answered);
    if (answered.status >= 300 && answered.status < 400 && init?.redirect === "error") return Promise.reject(new TypeError("fetch failed", { cause: new Error("unexpected redirect") }));
    return Promise.resolve(answered);
  };
  return { fetch, urls };
}

export function page(body: Page) {
  return Response.json(body);
}

export function missingPaymentPage() {
  return new Response("Missing", { status: 404 });
}

export function movedPaymentPage() {
  return new Response(null, { status: 302, headers: { location: "https://elsewhere.example/api/vault-payments" } });
}

export function unreachablePaymentPage() {
  return new TypeError("fetch failed", { cause: new Error("getaddrinfo EAI_AGAIN slop.cash") });
}

export function unavailablePaymentPage() {
  return new Response("Unavailable", { status: 503 });
}
