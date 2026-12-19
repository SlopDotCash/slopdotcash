// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { describe, expect, it } from "vitest";
import { transferAmount } from "../src/screens/security/payments/request.ts";

type Request = Parameters<typeof transferAmount>[0];
type Transfer = Parameters<typeof transferAmount>[1];

const request = (decimals: number) => ({ asset: { decimals } }) as unknown as Request;
const transfer = (amountBase: string) => ({ amountBase }) as unknown as Transfer;

describe("remaining transfer amount display", () => {
  it("formats a canonical base-unit amount at the asset decimals", () => {
    expect(transferAmount(request(6), transfer("1500000"))).toBe("1.5");
    expect(transferAmount(request(0), transfer("42"))).toBe("42");
  });

  it("reads a malformed amount as unavailable instead of throwing or reinterpreting it", () => {
    for (const amountBase of ["", " ", "1.5", "-1", "+1", "0x10", "1e6", " 1", "01"]) {
      expect(transferAmount(request(6), transfer(amountBase))).toBe("unavailable");
    }
  });

  it("keeps the exact base units when the asset decimals cannot be used", () => {
    for (const decimals of [-1, 37, 1.5, Number.NaN]) {
      expect(transferAmount(request(decimals), transfer("1500000"))).toBe("1500000 base units");
    }
  });
});
