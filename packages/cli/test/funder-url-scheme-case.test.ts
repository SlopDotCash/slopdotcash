// spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"
import { describe, expect, test } from "vitest";
import { validateOptionalHttpsUrl } from "../src/commands/usdInvoice.ts";

const citation = 'spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"';

describe("validateOptionalHttpsUrl", () => {
  test(`reads the funder URL scheme in any letter case (${citation})`, () => {
    expect(validateOptionalHttpsUrl("https://example.com/funder")).toEqual({ ok: true, value: "https://example.com/funder" });
    expect(validateOptionalHttpsUrl("HTTPS://example.com/funder")).toEqual({ ok: true, value: "https://example.com/funder" });
    expect(validateOptionalHttpsUrl("Https://Example.com/Funder")).toEqual({ ok: true, value: "https://Example.com/Funder" });
    expect(validateOptionalHttpsUrl(undefined)).toEqual({ ok: true, value: null });
    expect(validateOptionalHttpsUrl("http://example.com/funder").ok).toBe(false);
    expect(validateOptionalHttpsUrl("https:\\\\example.com/funder").ok).toBe(false);
    expect(validateOptionalHttpsUrl("HTTPS://user:secret@example.com/funder").ok).toBe(false);
  });
});
