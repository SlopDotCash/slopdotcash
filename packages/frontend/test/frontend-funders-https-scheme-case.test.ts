// spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"
import { describe, expect, it } from "vitest";
import { fundersValid } from "../src/reads/funders.vibe";

const readWith = (funderUrl: string) =>
  ({
    projectId: "eliza",
    total: 1,
    servedAt: "2026-12-06T00:10:00.000Z",
    deposits: [
      {
        id: "base-mainnet:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:0",
        projectId: "eliza",
        network: "base-mainnet",
        chain: "base",
        vault: "0x4444444444444444444444444444444444444444",
        depositor: "0x4444444444444444444444444444444444444444",
        amountBase: "5000000000",
        assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
        assetDecimals: 6,
        transactionId: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        depositedAt: "2026-12-06T00:05:00.000Z",
        invoiceAttribution: {
          invoiceId: 1,
          invoiceNumber: "INV-2026-0001",
          programmeKind: "sponsor-programme",
          funderName: "Acme Foundation",
          funderUrl,
          amountCents: 500_000,
          currency: "USD",
          fundedAt: "2026-12-06T00:06:00.000Z",
        },
      },
    ],
  }) as never;

describe("funders read funder URL", () => {
  it("accepts the https scheme in any case", () => {
    expect(fundersValid(readWith("https://acme.example"), "eliza")).toBe(true);
    expect(fundersValid(readWith("HTTPS://acme.example"), "eliza")).toBe(true);
    expect(fundersValid(readWith("Https://acme.example/fund"), "eliza")).toBe(true);
  });
  it("still rejects non-https and credentialed URLs", () => {
    expect(fundersValid(readWith("http://acme.example"), "eliza")).toBe(false);
    expect(fundersValid(readWith("HTTP://acme.example"), "eliza")).toBe(false);
    expect(fundersValid(readWith("https://user:secret@acme.example"), "eliza")).toBe(false);
    expect(fundersValid(readWith("javascript:alert(1)"), "eliza")).toBe(false);
  });
});
