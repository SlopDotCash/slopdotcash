// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("website IPv6 literals", () => {
  it("accepts a public IPv6 address", () => {
    expect(normalizeWebsiteInput("https://[2606:4700:4700::1111]/docs")).toEqual({
      ok: true,
      value: "https://[2606:4700:4700::1111]/docs",
    });
    expect(normalizeWebsiteInput("https://[2001:4860:4860::8888]")).toEqual({
      ok: true,
      value: "https://[2001:4860:4860::8888]",
    });
  });

  it("still refuses non-public IPv6 addresses", () => {
    for (const value of [
      "https://[::1]/admin",
      "https://[::]/admin",
      "https://[fe80::1]/admin",
      "https://[fd00::1]/admin",
      "https://[ff02::1]/admin",
      "https://[2001:db8::1]/admin",
      "https://[::ffff:127.0.0.1]/admin",
      "https://[64:ff9b::a9fe:a9fe]/admin",
    ]) {
      expect(normalizeWebsiteInput(value).ok).toBe(false);
    }
  });

  it("keeps domain and IPv4 handling unchanged", () => {
    expect(normalizeWebsiteInput("https://1.1.1.1")).toEqual({ ok: true, value: "https://1.1.1.1" });
    expect(normalizeWebsiteInput("https://127.0.0.1/admin").ok).toBe(false);
    expect(normalizeWebsiteInput("example.org/docs")).toEqual({ ok: true, value: "https://example.org/docs" });
  });
});
