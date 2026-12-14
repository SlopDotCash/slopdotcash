import { readFileSync } from "node:fs";
import type { Fetcher } from "@repo/platform/bindings";
import { Window } from "happy-dom";
import { vi } from "vitest";

export function shellSource(): string {
  return readFileSync(new URL("../../index.html", import.meta.url), "utf8");
}

export function redirectOf(path: string): string | undefined {
  const rules = readFileSync(new URL("../../public/_redirects", import.meta.url), "utf8").split("\n");
  return rules.find((rule) => rule.startsWith(`${path} `))?.slice(path.length + 1);
}

/** @throws {never} */
export function stubCaches(caches: unknown): void {
  vi.stubGlobal("caches", caches);
}

export function publicFile(name: string): string {
  return readFileSync(new URL(`../../public/${name}`, import.meta.url), "utf8");
}

/** @throws {SyntaxError} */
export function postings(html: string): unknown[] {
  return [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gsu)].map((found) => JSON.parse(found[1] ?? "") as unknown);
}

/** @throws {Error} */
export function xmlOf(text: string) {
  const parsed = new new Window().DOMParser().parseFromString(text, "application/xml");
  const all = (name: string) => [...parsed.getElementsByTagName(name)].map((found) => found.textContent);
  return {
    wellFormed: text.startsWith("<?xml") && all("parsererror").length === 0 && !/&(?!(?:amp|lt|gt|quot|#39);)/u.test(text),
    texts: (...names: ReadonlyArray<string>) => names.map(all),
    enclosures: [...parsed.getElementsByTagName("enclosure")].map((found) => [found.getAttribute("url"), found.getAttribute("length"), found.getAttribute("type")]),
  };
}

/** @throws {never} */
export function shellAssets(source: string = shellSource()): Fetcher {
  return {
    fetch: (request) => {
      const headers = { "content-type": "text/html; charset=utf-8", etag: '"shell"' };
      const unchanged = request.headers.get("if-none-match") === headers.etag;
      return Promise.resolve(unchanged ? new Response(null, { status: 304, headers }) : new Response(source, { headers }));
    },
  };
}

/** @throws {never} */
export function pageRequest(path: string, init?: RequestInit, host: string = "slop.cash"): Request {
  return new Request(`https://${host}${path}`, init);
}
