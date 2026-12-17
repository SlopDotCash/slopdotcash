import { describe, expect, it } from "vitest";
import { navigateWithin } from "../src/app/useAddress.ts";
describe("navigate within origin", () => {
  it("a cross-origin address is not pushed as within-site navigation", () => {
    const pushed: string[] = [];
    const original = globalThis.history;
    Object.defineProperty(globalThis, "history", { value: { pushState: (_s: unknown, _t: string, href: string) => pushed.push(href) }, configurable: true });
    try {
      navigateWithin("https://example.com/record");
      navigateWithin("//example.com/record");
      navigateWithin("/record");
    } finally {
      Object.defineProperty(globalThis, "history", { value: original, configurable: true });
    }
    expect(pushed).toEqual(["/record"]);
  });
});
