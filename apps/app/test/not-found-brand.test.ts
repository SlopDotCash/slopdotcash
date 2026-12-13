// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test, vi } from "vitest";
import { canonicalAddress } from "../src/address.ts";

vi.mock("../gen/app.ts", () => ({
  canonical: (segments: ReadonlyArray<string>) => segments.slice(0, 2),
  equal_app: (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
    left.length === right.length && left.every((segment, index) => segment === right[index]),
}));

const publicDir = new URL("../public/", import.meta.url);

function shownDomain(hostname: string): string {
  const html = readFileSync(new URL("404.html", publicDir), "utf8");
  const brand = /not-found-brand"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/.exec(html);
  let text = brand?.[1] ?? "";
  const script = /<script src="([^"]+)"><\/script>/.exec(html)?.[1];
  if (script !== undefined) {
    const source = readFileSync(new URL(script.replace(/^\//u, ""), publicDir), "utf8");
    const span = {
      set textContent(value: string) {
        text = value;
      },
      get textContent() {
        return text;
      },
    };
    runInNewContext(source, {
      document: { querySelector: () => span },
      location: { hostname },
    });
  }
  return text;
}

describe("static 404 brand", () => {
  test.each([
    ["slop.tech", "slop.tech"],
    ["www.slop.tech", "slop.tech"],
    ["www.slop.tech.", "slop.tech"],
    ["SLOP.TECH", "slop.tech"],
    ["slop.cash", "slop.cash"],
    ["www.slop.cash", "slop.cash"],
    ["staging.slop.cash", "slop.cash"],
    ["localhost", "slop.cash"],
    ["slop.tech..", "slop.cash"],
    ["evilslop.tech", "slop.cash"],
  ])('Name the serving domain on the static 404 page for host %s (spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host")', (host, expected) => {
    expect(shownDomain(host)).toBe(expected);
  });
});

describe("canonicalAddress project sections", () => {
  test("only the named sections become a fragment, not Object.prototype members", () => {
    expect(canonicalAddress("/projects/x/awards", "", "")).toBe("/projects/x#monthly-awards");
    expect(canonicalAddress("/projects/x/constructor", "", "")).toBe("/projects/x");
    expect(canonicalAddress("/projects/x/toString", "", "")).toBe("/projects/x");
  });
});
