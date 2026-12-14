import { describe, expect, it } from "vitest";
import { normalizeXInput } from "../src/kernels/projectLinks.ts";

describe("frontend X input normalization", () => {
  it("an X link on the trailing-dot host still names its account", () => {
    expect(normalizeXInput("https://x.com./slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://www.twitter.com./slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com.evil.example/slopcash").ok).toBe(false);
  });
});
