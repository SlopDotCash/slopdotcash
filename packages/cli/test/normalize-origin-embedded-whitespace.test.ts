import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("CLI normalizeOrigin embedded whitespace", () => {
  test("refuses an origin whose tab or newline would be silently removed", () => {
    for (const invalid of [
      "https://slop.cash\t.evil.com",
      "https://slop.cash\n.evil.com",
      "https://slop.cash\r.evil.com",
      "https:\\\\slop.cash",
      "https://slop.cash\\",
    ]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
  });

  test("still accepts a plain origin, padded or with a trailing slash", () => {
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("  https://slop.cash/  ")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  });
});
