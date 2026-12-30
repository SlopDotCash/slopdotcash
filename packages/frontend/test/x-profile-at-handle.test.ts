// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput, xHandle, xInputValue } from "../src/kernels/projectLinks.ts";

describe("X profile link with an @ handle", () => {
  it("stores an @-prefixed profile link as its bare X url", () => {
    const stored = { ok: true, value: "https://x.com/slopcash" };
    expect(normalizeXInput("https://x.com/@slopcash")).toEqual(stored);
    expect(normalizeXInput("x.com/@slopcash/")).toEqual(stored);
    expect(normalizeXInput("https://twitter.com/@slopcash")).toEqual(stored);
    expect(normalizeXInput("https://x.com/slopcash")).toEqual(stored);
  });

  it("still refuses anything but one profile", () => {
    expect(normalizeXInput("https://x.com/@slopcash/status/1").ok).toBe(false);
    expect(normalizeXInput("https://x.com/@@slopcash").ok).toBe(false);
    expect(normalizeXInput("https://x.com/@").ok).toBe(false);
  });

  it("reads the handle from a stored @-prefixed link", () => {
    expect(xHandle("https://x.com/@slopcash")).toBe("slopcash");
    expect(xInputValue("https://x.com/@slopcash")).toBe("@slopcash");
  });
});
