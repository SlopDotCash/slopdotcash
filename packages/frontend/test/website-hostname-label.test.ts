// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("project website hostname labels", () => {
  it("refuses a label longer than 63 characters", () => {
    expect(normalizeWebsiteInput(`https://${"a".repeat(64)}.example`).ok).toBe(false);
    expect(normalizeWebsiteInput(`https://${"a".repeat(63)}.example`).ok).toBe(true);
  });

  it("refuses labels that are not letter-digit-hyphen names", () => {
    for (const host of ["exa_mple.example", "-bad.example", "bad-.example"]) {
      expect(normalizeWebsiteInput(`https://${host}`).ok).toBe(false);
    }
  });

  it("still accepts ordinary and numeric hosts", () => {
    expect(normalizeWebsiteInput("https://good-name.example")).toEqual({ ok: true, value: "https://good-name.example" });
    expect(normalizeWebsiteInput("https://1.1.1.1")).toEqual({ ok: true, value: "https://1.1.1.1" });
  });
});
