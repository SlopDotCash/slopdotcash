import { describe, expect, test } from "vitest";
import { validateOptionalHttpsUrl } from "../src/commands/usdInvoice.ts";

describe("usd-invoice funder url", () => {
  test("canonicalises scheme and host case", () => {
    expect(validateOptionalHttpsUrl("HTTPS://ACME.example/Docs")).toEqual({ ok: true, value: "https://acme.example/Docs" });
    expect(validateOptionalHttpsUrl("https://acme.example")).toEqual({ ok: true, value: "https://acme.example" });
    expect(validateOptionalHttpsUrl(undefined)).toEqual({ ok: true, value: null });
  });

  test("refuses invisible and bidi characters in the url", () => {
    expect(validateOptionalHttpsUrl("https://exa\u200bmple.com/").ok).toBe(false);
    expect(validateOptionalHttpsUrl("https://example.com/\u202etxt").ok).toBe(false);
    expect(validateOptionalHttpsUrl("https://user:pass@example.com/").ok).toBe(false);
  });
});
