import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("CLI normalizeOrigin port validation", () => {
  test("rejects an origin whose port is zero instead of probing a port nothing can listen on", () => {
    for (const invalid of ["https://slop.cash:0", "http://127.0.0.1:0/", "https://[::1]:0"]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
  });

  test("still accepts ordinary and default ports", () => {
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash:443")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  });
});
