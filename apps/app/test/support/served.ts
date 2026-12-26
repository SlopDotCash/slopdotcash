import { readFileSync } from "node:fs";
import type { Fetcher } from "@repo/platform/bindings";
import { Window } from "happy-dom";
import { vi } from "vitest";

export function shellSource(): string {
  return readFileSync(new URL("../../index.html", import.meta.url), "utf8");
}

const patternPart = /(\*|:[A-Za-z]\w*)/u;

function redirectRules(): ReadonlyArray<{ readonly from: string; readonly answer: string }> {
  const lines = publicFile("_redirects").split("\n").map((line) => line.trim());
  return lines.filter((line) => line !== "" && !line.startsWith("#")).map((line) => {
    const [from = "", ...answer] = line.split(/\s+/u);
    return { from, answer: answer.join(" ") };
  });
}

function matches(from: string, path: string): boolean {
  const parts = from.split(patternPart).map((part) => (part === "*" ? ".*" : part.startsWith(":") ? "[^/]+" : part.replace(/[$()*+.?[\\\]^{|}]/gu, "\\$&")));
  return new RegExp(`^${parts.join("")}$`, "u").test(path);
}

export function redirectOf(path: string): string | undefined {
  return redirectRules().find((rule) => matches(rule.from, path))?.answer;
}

export function dynamicRedirects(): number {
  const rules = redirectRules();
  const first = rules.findIndex((rule) => patternPart.test(rule.from));
  return first === -1 ? 0 : rules.length - first;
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
export function shellAssets(): Fetcher {
  return {
    fetch: (request) => {
      const headers = { "content-type": "text/html; charset=utf-8", etag: '"shell"' };
      const unchanged = request.headers.get("if-none-match") === headers.etag;
      return Promise.resolve(unchanged ? new Response(null, { status: 304, headers }) : new Response(shellSource(), { headers }));
    },
  };
}

/** @throws {never} */
export function pageRequest(path: string, init?: RequestInit): Request {
  return new Request(`https://slop.cash${path}`, init);
}
