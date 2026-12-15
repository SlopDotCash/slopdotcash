// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("normalizeWebsiteInput reserved names", () => {
  it("refuses a website under a reserved top-level name", () => {
    for (const input of ["https://project.test/", "https://project.example/", "https://project.invalid/", "https://app.localhost/", "https://printer.local/", "https://wiki.internal/", "project.test"]) {
      expect(normalizeWebsiteInput(input).ok).toBe(false);
    }
  });

  it("keeps public websites as before", () => {
    expect(normalizeWebsiteInput("https://example.com/")).toEqual({ ok: true, value: "https://example.com/" });
    expect(normalizeWebsiteInput("slop.cash")).toEqual({ ok: true, value: "https://slop.cash" });
    expect(normalizeWebsiteInput("https://testing.example.org/").ok).toBe(true);
    expect(normalizeWebsiteInput("")).toEqual({ ok: true, value: null });
  });
});
