// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("website link characters", () => {
  it(`a website address carrying a backslash or control character is refused instead of stored raw (spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present")`, () => {
    expect(normalizeWebsiteInput("https://example.org/\\@evil.example/").ok).toBe(false);
    expect(normalizeWebsiteInput("https://example.org/\u0001x").ok).toBe(false);
    expect(normalizeWebsiteInput("https://example.org/docs?lang=en\u007f").ok).toBe(false);
    expect(normalizeWebsiteInput("https://example.org/\u0085x").ok).toBe(false);
    expect(normalizeWebsiteInput("https://example.org/docs?lang=en\u009f").ok).toBe(false);
    expect(normalizeWebsiteInput("https://example.org/docs?lang=en")).toEqual({ ok: true, value: "https://example.org/docs?lang=en" });
    expect(normalizeWebsiteInput("example.org:8443/docs")).toEqual({ ok: true, value: "https://example.org:8443/docs" });
  });
});
