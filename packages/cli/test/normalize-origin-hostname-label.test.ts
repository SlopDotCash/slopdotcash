import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("normalizeOrigin hostname labels", () => {
  test("refuses an origin whose hostname is not made of valid DNS labels", () => {
    for (const invalid of ["https://foo_bar.example", "https://-bad.example", "https://bad-.example", "https://a..example"]) {
      expect(normalizeOrigin(invalid)).toBeUndefined();
    }
    expect(normalizeOrigin("https://staging.slop.cash")).toBe("https://staging.slop.cash");
    expect(normalizeOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(normalizeOrigin("http://[::1]:8787")).toBe("http://[::1]:8787");
    expect(normalizeOrigin("http://localhost:8787")).toBe("http://localhost:8787");
  });
});
