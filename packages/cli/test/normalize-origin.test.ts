import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("CLI normalizeOrigin validation", () => {
  test("accepts valid http and https origins with optional trailing slash", () => {
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash/")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(normalizeOrigin("http://[::1]:8787/")).toBe("http://[::1]:8787");
    expect(normalizeOrigin("https://slop.cash:443/")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash:8443/")).toBe("https://slop.cash:8443");
  });

  test("rejects URLs carrying a path, query, fragment, embedded credentials, or port zero", () => {
    for (const invalid of [
      "https://slop.cash/staging",
      "https://slop.cash//",
      "https://slop.cash/?env=staging",
      "https://slop.cash?",
      "https://slop.cash/#section",
      "https://slop.cash#",
      "https://user:secret@slop.cash",
      "https://user@slop.cash",
      "https://:@slop.cash",
      "https://slop.cash:0",
      "https://slop.cash:000/",
      "http://127.0.0.1:0",
      "http://[::1]:0/",
      "ftp://slop.cash",
      "",
    ]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
  });
});
