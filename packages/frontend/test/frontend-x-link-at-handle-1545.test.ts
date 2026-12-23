// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput } from "../src/kernels/projectLinks.ts";
describe("X link recording spelling", () => {
  it("names the account in a link written with an @", () => {
    expect(normalizeXInput("x.com/@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/@slopcash/")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://twitter.com/@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
  });
  it("still names an ordinary handle or link as before", () => {
    expect(normalizeXInput("@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/@@slopcash").ok).toBe(false);
    expect(normalizeXInput("https://x.com/@").ok).toBe(false);
    expect(normalizeXInput("https://example.com/@slopcash").ok).toBe(false);
  });
});
