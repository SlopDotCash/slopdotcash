// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("normalizeWebsiteInput hostname labels", () => {
  it("refuses a hostname label that is not a DNS label", () => {
    expect(normalizeWebsiteInput("https://-bad-.example.com").ok).toBe(false);
    expect(normalizeWebsiteInput("https://exa_mple.com").ok).toBe(false);
    expect(normalizeWebsiteInput(`https://${"a".repeat(64)}.com`).ok).toBe(false);
    expect(normalizeWebsiteInput("https://example..org").ok).toBe(false);
  });

  it("still accepts ordinary hostnames and a public IPv4 address", () => {
    expect(normalizeWebsiteInput("https://docs.acme.example")).toEqual({ ok: true, value: "https://docs.acme.example" });
    expect(normalizeWebsiteInput("https://1.1.1.1")).toEqual({ ok: true, value: "https://1.1.1.1" });
    expect(normalizeWebsiteInput(`https://${"a".repeat(63)}.com`).ok).toBe(true);
  });
});
