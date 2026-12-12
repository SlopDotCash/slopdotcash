import { readFileSync } from "node:fs";
import type { Fetcher } from "@repo/platform/bindings";

export function shellSource(): string {
  return readFileSync(new URL("../../index.html", import.meta.url), "utf8");
}

export function redirectOf(path: string): string | undefined {
  const rules = readFileSync(new URL("../../public/_redirects", import.meta.url), "utf8").split("\n");
  return rules.find((rule) => rule.startsWith(`${path} `))?.slice(path.length + 1);
}

/** @throws {never} */
export function shellAssets(): Fetcher {
  return {
    fetch: () =>
      Promise.resolve(
        new Response(shellSource(), { headers: { "content-type": "text/html; charset=utf-8" } }),
      ),
  };
}

/** @throws {never} */
export function pageRequest(path: string, init?: RequestInit): Request {
  return new Request(`https://slop.cash${path}`, init);
}
