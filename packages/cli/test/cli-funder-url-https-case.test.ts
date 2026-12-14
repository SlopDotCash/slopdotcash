// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { describe, expect, it } from "vitest";
import { validateOptionalHttpsUrl } from "../src/commands/usdInvoice.ts";

const citation = `spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"`

describe("validateOptionalHttpsUrl", () => {
  it(`reads a funder URL https scheme in any letter case (${citation})`, () => {
    expect(["https://acme.example/fund", "HTTPS://ACME.example/fund", "Https://Acme.Example/Fund", "http://acme.example/fund", "https://user@acme.example/fund"].map((value) => validateOptionalHttpsUrl(value))).toEqual([{ ok: true, value: "https://acme.example/fund" }, { ok: true, value: "https://acme.example/fund" }, { ok: true, value: "https://acme.example/Fund" }, { ok: false, message: "--funder-url must be a valid https:// URL (at most 200 characters)." }, { ok: false, message: "--funder-url must be a valid https:// URL without credentials." }]);
    expect(validateOptionalHttpsUrl(undefined)).toEqual({ ok: true, value: null });
  })
})
