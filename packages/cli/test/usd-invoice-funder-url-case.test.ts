// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { describe, expect, test } from "vitest";
import { validateOptionalHttpsUrl } from "../src/commands/usdInvoice.ts";

describe("usd-invoice --funder-url validation", () => {
  test("accepts the https scheme in any case", () => {
    for (const url of [
      "https://example.com/fund",
      "HTTPS://example.com/fund",
      "Https://example.com/fund",
    ]) {
      expect(validateOptionalHttpsUrl(url)).toEqual({ ok: true, value: url });
    }
    expect(validateOptionalHttpsUrl(undefined)).toEqual({ ok: true, value: null });
  });

  test("still rejects non-https and credentialed URLs", () => {
    for (const url of [
      "http://example.com/fund",
      "HTTP://example.com/fund",
      "https://user:secret@example.com/fund",
      "example.com/fund",
    ]) {
      expect(validateOptionalHttpsUrl(url).ok).toBe(false);
    }
  });
});
