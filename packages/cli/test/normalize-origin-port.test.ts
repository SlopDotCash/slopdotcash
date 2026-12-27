import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("CLI normalizeOrigin port validation", () => {
  test("refuses an origin on port 0, which no server can listen on", () => {
    for (const invalid of [
      "https://slop.cash:0",
      "https://slop.cash:000",
      "http://127.0.0.1:0",
      "http://[::1]:0/",
    ]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
  });

  test("keeps origins with no port, the default port, or a real port", () => {
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash:443")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(normalizeOrigin("http://[::1]:8787/")).toBe("http://[::1]:8787");
  });
});
