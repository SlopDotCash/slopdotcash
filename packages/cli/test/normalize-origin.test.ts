import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("CLI normalizeOrigin validation", () => {
  test("accepts valid http and https origins with optional trailing slash", () => {
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash/")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(normalizeOrigin("http://[::1]:8787/")).toBe("http://[::1]:8787");
  });

  test("rejects URLs carrying a path, query, fragment, or embedded credentials", () => {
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
      "ftp://slop.cash",
      "https://slop.\tcash",
      "https://slop.cash\n.evil.example",
      "https://slop.cash\r.evil.example",
      "https://slop\u200bcash.example",
      "https://slop\u00adcash.example",
      "https://slop\u2060cash.example",
      "https://slop\ufeffcash.example",
      "",
    ]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
  });
});
