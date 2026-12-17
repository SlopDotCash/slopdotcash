import { describe, expect, it } from "vitest";
import { webStorage } from "../src/platform/webStorage.ts";
describe("cased storage area", () => {
  it("an unlisted storage area does not fall through to local storage", () => {
    const fake = { length: 0 } as Storage;
    const scope = globalThis as Record<string, unknown>;
    scope.localStorage = fake;
    try {
      expect(webStorage("Session" as never)).toBeUndefined();
      expect(webStorage("local")).toBe(fake);
    } finally {
      delete scope.localStorage;
    }
  });
});
