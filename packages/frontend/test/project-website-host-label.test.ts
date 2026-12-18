// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("project website host labels", () => {
  it("accepts an ordinary https website", () => {
    expect(normalizeWebsiteInput("https://example.org/docs")).toEqual({ ok: true, value: "https://example.org/docs" });
    expect(normalizeWebsiteInput("https://my-site.example.org")).toEqual({ ok: true, value: "https://my-site.example.org" });
  });

  it("refuses a host label that cannot be a DNS label", () => {
    for (const input of ["https://-example.org", "https://example-.org", "https://_example.org", "https://exa_mple.org"]) {
      expect(normalizeWebsiteInput(input).ok).toBe(false);
    }
  });
});
