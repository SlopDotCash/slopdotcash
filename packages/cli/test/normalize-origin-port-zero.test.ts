import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("normalizeOrigin port", () => {
  test("refuses an origin whose port is zero", () => {
    for (const invalid of ["https://example.com:0", "http://127.0.0.1:0000", "http://[::1]:0"]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  });
});
