import { describe, expect, it } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("cli verify-live origin", () => {
  it("a trailing-dot origin is the origin it names", () => {
    expect(normalizeOrigin("https://slop.cash./")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop.cash.:8443")).toBe("https://slop.cash:8443");
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin("http://[::1]:8787/")).toBe("http://[::1]:8787");
  });
});
